import logging
import os
import math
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
            rows.append({"id": oid, "event_id": e.get("eventID"), "player_id": over.get("playerID"), "player": p.get("name") or over.get("playerID"), "team": teams.get(p.get("teamID"), ""),
                         "game": game, "starts_at": e["status"].get("startsAt"), "line": line,
                         "pp_link": pp.get("deeplink"), "pp_under_link": ppu.get("deeplink"), "fanatics": fan})
    return rows


DFS = {"prizepicks", "underdog", "sleeper", "unknown"}  # flat +100 pick'em sites carry no price info
N = NormalDist()




def _poisson_mean(line, p_over):
    """Mean of a Poisson count whose P(X > line) equals p_over (threes made are low, skewed counts)."""
    k = math.floor(line)
    def over(lam):
        term = cdf = math.exp(-lam)
        for i in range(1, k + 1):
            term *= lam / i
            cdf += term
        return 1 - cdf
    lo, hi = 0.01, 30.0
    for _ in range(50):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if over(mid) < p_over else (lo, mid)
    return (lo + hi) / 2


# Each book's no-vig line -> projected mean.
TO_MEAN = {"points": lambda line, p: line + max(4.0, 0.3 * line) * N.inv_cdf(p), "threePointersMade": _poisson_mean}
STATS = {"fieldGoalsAttempted": "field goals attempted", "threePointersAttempted": "threes attempted",
         "twoPointersAttempted": "twos attempted", "fieldGoalsMade": "field goals made"}


def _consensus(events, stat):
    """playerID -> (projection, #books): each book's no-vig projection, averaged across books."""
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
                meds.append(max(0.0, TO_MEAN[stat](line, min(max(p, 0.02), 0.98))))
            if meds:
                out[over.get("playerID")] = (round(sum(meds) / len(meds), 2), len(meds))
    return out


def _sides(mu, L):
    sd = max(1.0, 1.25 * mu ** 0.5)  # counts vary a bit more than Poisson
    if L == int(L):  # whole-number line: landing on it is a push
        over, under = 1 - N.cdf((L + 0.5 - mu) / sd), N.cdf((L - 0.5 - mu) / sd)
        tot = over + under
        return over / tot, under / tot
    over = 1 - N.cdf((L - mu) / sd)
    return over, 1 - over


def model(row, season, stat="fieldGoalsAttempted"):
    """Project the shot stat from sportsbook points/threes lines and season shooting."""
    s = season
    if not s or s.get("tot_fga", 0) < 20 or not s.get("gp"):
        return None
    pts, p3m = row.get("proj_pts"), row.get("proj_3pm")
    tp_pct = s["tot_3pm"] / s["tot_3pa"] if s["tot_3pa"] >= 10 else None
    two_pct = (s["tot_fgm"] - s["tot_3pm"]) / (s["tot_fga"] - s["tot_3pa"]) if s["tot_fga"] - s["tot_3pa"] >= 10 else None
    fta_g = s.get("tot_fta", 0) / s["gp"]
    ft_pct = s["tot_ftm"] / s["tot_fta"] if s.get("tot_fta") else 0
    ftm_g = fta_g * ft_pct  # free throws made per game = FTA/g x FT%
    if p3m is None:  # no threes line: season makes per game
        p3m = s["tot_3pm"] / s["gp"]
    pps = (2 * s["tot_fgm"] + s["tot_3pm"]) / s["tot_fga"]  # = 2*FG% + 3PA rate*3P%
    ft_share = s["tot_ftm"] / s["tot_pts"] if s["tot_pts"] else 0
    fgm = (pts - ftm_g - p3m) / 2 if pts else None  # 2*FGM + 3PM = points from the field
    if stat == "fieldGoalsAttempted":
        mu = (pts - ftm_g) / pps if pts else None  # points from the field / points per shot
    elif stat == "threePointersAttempted":
        mu = p3m / tp_pct if tp_pct else None
    elif stat == "fieldGoalsMade":
        mu = fgm
    else:  # twos attempted = (FGM - 3PM) / 2P%
        mu = (fgm - p3m) / two_pct if fgm is not None and two_pct else None
    if mu is None or mu <= 0:
        return None
    over, under = _sides(mu, row["line"])
    return {"proj": round(mu, 1), "proj_3pm_used": round(p3m, 2), "pps": round(pps, 3), "fg_pct": round(s["tot_fgm"] / s["tot_fga"], 3),
            "tp_pct": round(tp_pct, 3) if tp_pct else None, "two_pct": round(two_pct, 3) if two_pct else None,
            "ftm_g": round(ftm_g, 2), "fta_g": round(fta_g, 2), "ft_pct": round(ft_pct, 3), "ft_share": round(ft_share, 3), "over": round(over, 4), "under": round(under, 4)}


async def _proj(stat):
    hit = _cache.get(("proj", stat))
    if hit and time.time() - hit["t"] < 120:
        return hit["data"]
    try:
        data = _consensus(await _events(stat, books=None), stat)
    except httpx.HTTPError as e:
        logger.warning("SportsGameOdds %s lines failed: %s", stat, e)
        return (hit or {}).get("data", {})
    _cache[("proj", stat)] = {"t": time.time(), "data": data}
    return data


async def board(stat="fieldGoalsAttempted"):
    hit = _cache.get(stat)
    if hit and time.time() - hit["t"] < 120:
        return hit["data"]
    rows = _rows(await _events(stat))
    pts, threes = await _proj("points"), await _proj("threePointersMade")
    for r in rows:
        pid = r.pop("player_id")
        r["proj_pts"], r["proj_books"] = pts.get(pid, (None, 0))
        r["proj_3pm"], r["proj_3pm_books"] = threes.get(pid, (None, 0))
    data = {"rows": rows, "updated_at": time.time()}
    _cache[stat] = {"t": time.time(), "data": data}
    return data
