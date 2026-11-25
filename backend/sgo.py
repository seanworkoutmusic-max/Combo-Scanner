import logging
import os
import time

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


async def _events(stat):
    """Upcoming NBA events with only this stat's over/under odds (follows pagination)."""
    out, cursor = [], None
    async with httpx.AsyncClient(timeout=30) as c:
        for _ in range(5):
            params = {"leagueID": "NBA", "oddsAvailable": "true", "started": "false", "limit": 50,
                      "oddID": f"{stat}-PLAYER_ID-game-ou-over", "includeOpposingOdds": "true", "bookmakerID": "prizepicks,fanatics"}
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
            rows.append({"id": oid, "player": p.get("name") or over.get("playerID"), "team": teams.get(p.get("teamID"), ""),
                         "game": game, "starts_at": e["status"].get("startsAt"), "line": line,
                         "pp_link": pp.get("deeplink"), "fanatics": fan})
    return rows


async def board(stat="fieldGoalsAttempted"):
    hit = _cache.get(stat)
    if hit and time.time() - hit["t"] < 120:
        return hit["data"]
    rows = _rows(await _events(stat))
    data = {"rows": rows, "updated_at": time.time()}
    _cache[stat] = {"t": time.time(), "data": data}
    return data
