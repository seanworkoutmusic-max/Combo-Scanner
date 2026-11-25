import logging
import os
import time
from statistics import NormalDist

import httpx

logger = logging.getLogger(__name__)
API = "https://api.sportsgameodds.com/v2/events"
_cache = {}


def configured():
    return bool(os.environ.get("SPORTSGAMEODDS_API_KEY"))


def _prob(american):
    try:
        a = float(american)
    except (TypeError, ValueError):
        return None
    return 100 / (a + 100) if a > 0 else -a / (-a + 100)


async def _events(stat, books="prizepicks,fanatics"):
    """Upcoming NBA events with only this stat's over/under odds (follows pagination)."""
    out, cursor = [], None
    async with httpx.AsyncClient(timeout=30) as c:
        for _ in range(5):
            params = {"leagueID": "NBA", "oddsAvailable": "true", "started": "false", "limit": 50,
                      "oddID": f"{stat}-PLAYER_ID-game-ou-over", "includeOpposingOdds": "true"}
            if books:
                params["bookmakerID"] = books
            if cursor:
                params["cursor"] = cursor
            r = await c.get(API, params=params, headers={"x-api-key": os.environ["SPORTSGAMEODDS_API_KEY"]})
            r.raise_for_status()
            d = r.json()
            out += d.get("data", [])
            cursor = d.get("nextCursor")
            if not cursor:
                break
    return out


def _book(o, b):
    v = (o or {}).get("byBookmaker", {}).get(b) or {}
    return v if v.get("available", True) and v.get("overUnder") is not None else None


def _rows(events):
    rows = []
    for e in events:
        teams = {e["teams"][s].get("teamID"): e["teams"][s]["names"]["short"] for s in ("home", "away")}
        game = f"{e['teams']['away']['names']['short']} @ {e['teams']['home']['names']['short']}"
        for oid, over in e.get("odds", {}).items():
            if over.get("sideID") != "over":
                continue
            under = e["odds"].get(over.get("opposingOddID"))
            pp = _book(over, "prizepicks")
            if not pp:
                continue
            ppu = _book(under, "prizepicks") or {}
            p = e.get("players", {}).get(over.get("playerID")) or {}
            fo, fu = _book(over, "fanatics"), _book(under, "fanatics")
            line = float(pp["overUnder"])
            fan = None
            if fo or fu:
                fline = float((fo or fu)["overUnder"])
                po, pu = _prob((fo or {}).get("odds")), _prob((fu or {}).get("odds"))
                fair = po / (po + pu) if po and pu else None  # devig when both sides are posted
                fan = {"line": fline, "over": (fo or {}).get("odds"), "under": (fu or {}).get("odds"),
                       "fair_over": round(fair, 4) if fair else None, "same_line": fline == line}
            rows.append({"id": oid, "player_id": over.get("playerID"), "player": p.get("name") or over.get("playerID"), "team": teams.get(p.get("teamID"), ""),
                         "game": game, "starts_at": e["status"].get("startsAt"), "line": line,
                         "pp_link": pp.get("deeplink"), "pp_under_link": ppu.get("deeplink"), "fanatics": fan})
    return rows


DFS = {"prizepicks", "underdog", "sleeper", "unknown"}  # flat +100 pick'em sites carry no price info
N = NormalDist()


def _points_proj(events):
    """playerID -> (projected points, #books): each book's no-vig median, averaged across books."""
    out = {}
    for e in events:
        for over in e.get("odds", {}).values():
            if over.get("sideID") != "over":
                continue
            under = e["odds"].get(over.get("opposingOddID")) or {}
            meds = []
            for b, v in (over.get("byBookmaker") or {}).items():
                u = (under.get("byBookmaker") or {}).get(b)
                if b in DFS or not u or not v.get("available", True) or v.get("overUnder") is None or u.get("overUnder") != v.get("overUnder"):
                    continue
                po, pu = _prob(v.get("odds")), _prob(u.get("odds"))
                if not po or not pu:
                    continue
                line, p = float(v["overUnder"]), po / (po + pu)
                sd = max(4.0, 0.3 * line)  # rough game-to-game points spread
                meds.append(line + sd * N.inv_cdf(min(max(p, 0.02), 0.98)))
            if meds:
                out[over.get("playerID")] = (round(sum(meds) / len(meds), 2), len(meds))
    return out


def model(row, season):
    """Project FGA from the points line and season shooting: (proj pts - FT pts) / points per shot."""
    pp = row.get("proj_pts")
    if not pp or not season or season.get("tot_fga", 0) < 20:
        return None
    pps = (2 * season["tot_fgm"] + season["tot_3pm"]) / season["tot_fga"]  # = 2*FG% + 3PA rate*3P%
    ft_share = season["tot_ftm"] / season["tot_pts"] if season["tot_pts"] else 0
    fga = pp * (1 - ft_share) / pps
    sd = max(1.5, 1.25 * fga ** 0.5)  # attempts vary a bit more than Poisson
    L = row["line"]
    if L == int(L):  # whole-number line: landing on it is a push
        over, under = 1 - N.cdf((L + 0.5 - fga) / sd), N.cdf((L - 0.5 - fga) / sd)
        tot = over + under
        over, under = over / tot, under / tot
    else:
        over = 1 - N.cdf((L - fga) / sd)
        under = 1 - over
    return {"fga": round(fga, 1), "pps": round(pps, 3), "fg_pct": round(season["tot_fgm"] / season["tot_fga"], 3),
            "tp_pct": round(season["tot_3pm"] / season["tot_3pa"], 3) if season["tot_3pa"] else None,
            "ft_share": round(ft_share, 3), "season_fga": season.get("fga"), "over": round(over, 4), "under": round(under, 4)}


async def board(stat="fieldGoalsAttempted"):
    hit = _cache.get(stat)
    if hit and time.time() - hit["t"] < 120:
        return hit["data"]
    rows = _rows(await _events(stat))
    try:
        proj = _points_proj(await _events("points", books=None))
    except httpx.HTTPError as e:
        logger.warning("SportsGameOdds points lines failed: %s", e)
        proj = {}
    for r in rows:
        r["proj_pts"], r["proj_books"] = proj.get(r.pop("player_id"), (None, 0))
    data = {"rows": rows, "updated_at": time.time()}
    _cache[stat] = {"t": time.time(), "data": data}
    return data
