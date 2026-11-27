"""Weekly NFL fantasy rankings built from sportsbook player props (Yahoo default scoring, full PPR by default).

Every book's main over/under line is devigged and turned into an expected stat; the books are then averaged.
"""
import asyncio
import logging
import math
import os
import time
from statistics import NormalDist, median

import httpx

import oddsblaze
from kalshi import norm_name

logger = logging.getLogger(__name__)

BOOKS = {"draftkings": "DraftKings", "fanduel": "FanDuel", "betmgm": "BetMGM", "caesars": "Caesars", "fanatics": "Fanatics", "hard-rock": "Hard Rock"}
ESPN = "https://site.api.espn.com/apis/site/v2/sports/football/nfl"

# Yahoo default league scoring. Receptions: 1 = full PPR (Yahoo's PPR default), 0.5 = half, 0 = standard.
SCORING = {"pass_yds": 0.04, "pass_td": 4, "int": -1, "rush_yds": 0.1, "rec_yds": 0.1, "td": 6}
REC_PTS = {"ppr": 1.0, "half": 0.5, "std": 0.0}
# Kicking-points props count every FG as 3. Yahoo pays 4 for 40-49 yards and 5 for 50+, worth about 12% more on average.
K_BONUS = 1.12

# Spread of each stat around its median, as a share of the line (used to turn a devigged over % into an expected value).
CV = {"pass_yds": 0.28, "rush_yds": 0.55, "rec_yds": 0.6, "rec": 0.45, "kp": 0.4}
FLOOR = {"pass_yds": 150, "rush_yds": 15, "rec_yds": 15, "rec": 2, "kp": 5}
POISSON = {"pass_td", "int", "td"}
SKIP = ("quarter", "1st", "2nd", "3rd", "4th", "half", "longest", "first", "last", "alt", "+", " and ", "&", "milestone", "season", "drive")


def stat_of(market):
    """Map a sportsbook market name to our stat key by keyword, so naming differences between books don't matter."""
    m = (market or "").lower()
    if "anytime" in m and ("touchdown" in m or " td" in m):
        return "atd"
    if any(s in m for s in SKIP):
        return None
    if "kicking points" in m:
        return "kp"
    if "passing yards" in m or "pass yards" in m:
        return "pass_yds"
    if ("passing" in m or "pass" in m) and ("touchdown" in m or "tds" in m):
        return "pass_td"
    if "touchdown" in m and not any(w in m for w in ("pass", "rushing", "receiving", "defense", "return", "kick")):
        return "td"  # "Player Touchdowns" over/under 0.5: same thing as anytime TD
    if "interception" in m and "defense" not in m:
        return "int"
    if "rushing yards" in m or "rush yards" in m:
        return "rush_yds"
    if "receiving yards" in m or "rec yards" in m:
        return "rec_yds"
    if "receptions" in m:
        return "rec"
    return None


def american_prob(a):
    try:
        a = float(str(a).replace("+", ""))
    except (TypeError, ValueError):
        return None
    if -100 < a < 100:
        return None
    return 100 / (a + 100) if a > 0 else -a / (-a + 100)


def _poisson_over(lam, line):
    k = math.floor(line)
    return 1 - sum(math.exp(-lam) * lam ** i / math.factorial(i) for i in range(k + 1))


def expected(stat, line, p_over):
    """Expected value of a stat from its main line and the devigged chance of the Over."""
    p = min(max(p_over, 0.03), 0.97)
    if stat in POISSON:
        lo, hi = 0.0, 10.0
        for _ in range(60):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if _poisson_over(mid, line) < p else (lo, mid)
        return (lo + hi) / 2
    sigma = CV[stat] * max(line, FLOOR[stat])
    return max(0.0, line + NormalDist().inv_cdf(p) * sigma)


def anytime_td(p_yes):
    """Expected rushing + receiving TDs from the fair anytime-TD chance (Poisson)."""
    p = min(max(p_yes, 0.0), 0.95)
    return -math.log(1 - p)


def book_projection(odds):
    """odds: list of OddsBlaze odds for one book. Returns {player_key: {"name", "event", stat: value}}."""
    sides = {}  # (player, stat, line) -> {"Over": prob, "Under": prob}
    atd = {}
    names, events = {}, {}
    for o, ev in odds:
        stat = stat_of(o.get("market"))
        if not stat:
            continue
        sel = o.get("selection") or {}
        name = (o.get("player") or {}).get("name") or sel.get("name")
        side = sel.get("side")
        p = american_prob(o.get("price"))
        if not name or p is None:
            continue
        key = norm_name(name)
        names.setdefault(key, name)
        events.setdefault(key, ev)
        if stat == "atd":
            if side in (None, "Yes", "Over") or side == name:
                atd.setdefault(key, {})["yes"] = p
            elif side in ("No", "Under"):
                atd.setdefault(key, {})["no"] = p
            continue
        try:
            line = float(sel.get("line"))
        except (TypeError, ValueError):
            continue
        if side in ("Over", "Under"):
            sides.setdefault((key, stat, line), {})[side] = p
    out = {}
    best = {}  # (player, stat) -> (distance from a coin flip, line, fair over)
    for (key, stat, line), s in sides.items():
        if "Over" not in s or "Under" not in s:
            continue
        fair = s["Over"] / (s["Over"] + s["Under"])
        d = abs(fair - 0.5)
        if (key, stat) not in best or d < best[(key, stat)][0]:
            best[(key, stat)] = (d, line, fair)
    for (key, stat), (_, line, fair) in best.items():
        out.setdefault(key, {"name": names[key], "event": events[key]})[stat] = expected(stat, line, fair)
    for key, s in atd.items():
        if "yes" not in s:
            continue
        fair = s["yes"] / (s["yes"] + s["no"]) if "no" in s else s["yes"] / 1.08  # one-sided: strip a typical hold
        out.setdefault(key, {"name": names[key], "event": events[key]})["td"] = anytime_td(fair)
    return out


def points(stats, pos, scoring="ppr"):
    if pos == "K":
        return stats.get("kp", 0) * K_BONUS
    return (sum(stats.get(k, 0) * v for k, v in SCORING.items()) + stats.get("rec", 0) * REC_PTS.get(scoring, 1.0))


_cache = {"t": 0, "data": None}
_espn = {"t": 0, "players": {}, "week": None}


async def _book_odds(client, book):
    await oddsblaze._all_limit.wait()
    r = await client.get(oddsblaze.ODDS, params={"key": os.environ["ODDSBLAZE_API_KEY"], "sportsbook": book, "league": "nfl", "live": "false"})
    if r.status_code != 200:
        logger.info("OddsBlaze %s NFL unavailable: %s", book, r.status_code)
        return []
    out = []
    for e in r.json().get("events", []):
        ev = {"away": e["teams"]["away"].get("abbreviation"), "home": e["teams"]["home"].get("abbreviation"), "date": e.get("date")}
        out += [(o, ev) for o in e.get("odds", [])]
    return out


async def _espn_players(client, ttl=6 * 3600):
    """{norm_name: {"pos", "team", "headshot"}} from every NFL roster, plus the current week number."""
    if _espn["players"] and time.time() - _espn["t"] < ttl:
        return _espn
    teams = (await client.get(f"{ESPN}/teams")).json()["sports"][0]["leagues"][0]["teams"]
    sem = asyncio.Semaphore(8)

    async def roster(t):
        async with sem:
            r = await client.get(f"{ESPN}/teams/{t['team']['id']}/roster")
        return t["team"]["abbreviation"], r.json().get("athletes", []) if r.status_code == 200 else []
    players = {}
    for abbr, groups in await asyncio.gather(*(roster(t) for t in teams)):
        for g in groups:
            for a in g.get("items", []):
                pos = (a.get("position") or {}).get("abbreviation")
                if pos in ("QB", "RB", "FB", "WR", "TE", "PK", "K"):
                    players[norm_name(a.get("fullName"))] = {"pos": {"FB": "RB", "PK": "K"}.get(pos, pos), "team": abbr,
                                                             "headshot": (a.get("headshot") or {}).get("href")}
    week = None
    try:
        week = (await client.get(f"{ESPN}/scoreboard")).json().get("week", {}).get("number")
    except (httpx.HTTPError, ValueError):
        pass
    _espn.update(t=time.time(), players=players, week=week)
    return _espn


ALIAS = {"WAS": "WSH", "JAC": "JAX", "LA": "LAR", "LV": "LV", "OAK": "LV"}


def _guess_pos(stats):
    if "pass_yds" in stats:
        return "QB"
    if "kp" in stats:
        return "K"
    if stats.get("rush_yds", 0) > stats.get("rec_yds", 0):
        return "RB"
    return "WR"


async def rankings(ttl=600):
    if _cache["data"] and time.time() - _cache["t"] < ttl:
        return _cache["data"]
    if not oddsblaze.configured():
        return {"players": [], "week": None, "books": [], "updated_at": None, "configured": False}
    client = oddsblaze._http()
    res = await asyncio.gather(*(_book_odds(client, b) for b in BOOKS), return_exceptions=True)
    per_book = {b: book_projection(r) for b, r in zip(BOOKS, res) if isinstance(r, list) and r}
    try:
        espn = await _espn_players(client)
    except (httpx.HTTPError, ValueError, KeyError, IndexError) as e:
        logger.warning("ESPN NFL rosters failed: %s", e)
        espn = {"players": {}, "week": _espn.get("week")}
    merged = {}
    for b, proj in per_book.items():
        for key, row in proj.items():
            m = merged.setdefault(key, {"name": row["name"], "event": row["event"], "vals": {}, "books": set()})
            m["books"].add(BOOKS[b])
            for k, v in row.items():
                if k not in ("name", "event"):
                    m["vals"].setdefault(k, []).append(v)
    players = []
    for key, m in merged.items():
        stats = {k: round(median(v), 2) for k, v in m["vals"].items()}
        info = espn["players"].get(key) or {}
        pos = info.get("pos") or _guess_pos(stats)
        if pos == "QB" and "pass_yds" not in stats:
            continue  # backup QB with only a rushing or TD line
        ev = m["event"]
        team = info.get("team")
        home = ALIAS.get(ev["home"], ev["home"])
        away = ALIAS.get(ev["away"], ev["away"])
        if team and ALIAS.get(team, team) == home:
            opp, at_home = away, True
        elif team and ALIAS.get(team, team) == away:
            opp, at_home = home, False
        else:
            team, opp, at_home = None, None, None
        players.append({"key": key, "name": m["name"], "pos": pos, "team": team, "opp": opp, "home": at_home, "kickoff": ev.get("date"),
                        "headshot": info.get("headshot"), "stats": stats, "books": sorted(m["books"]),
                        "pts": round(points(stats, pos), 2)})
    players.sort(key=lambda p: -p["pts"])
    data = {"players": players, "week": espn.get("week"), "books": sorted({BOOKS[b] for b in per_book}), "configured": True,
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    _cache.update(t=time.time(), data=data)
    return data
