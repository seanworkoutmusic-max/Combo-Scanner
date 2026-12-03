"""NFL PrizePicks Fantasy Score vs a sportsbook-implied projection.

Sportsbook side (The Odds API, americanfootball_nfl): receptions, receiving / rushing / passing yards,
passing TDs, interceptions and anytime TD. Each book's line is devigged and turned into an expected
value for that stat, the books are averaged, and the stats are scored with PrizePicks NFL scoring.

PrizePicks side: the public projections board (standard "Fantasy Score" lines only, no goblins/demons).
"""
import asyncio
import logging
import math
import os
import time
from statistics import NormalDist, mean

import httpx

from kalshi import norm_name

logger = logging.getLogger(__name__)

ODDS_BASE = "https://api.the-odds-api.com/v4/sports/americanfootball_nfl"
PP_URL = "https://api.prizepicks.com/projections"
PP_NFL_LEAGUE = 9
PP_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    "Accept": "application/json", "Referer": "https://app.prizepicks.com/", "Origin": "https://app.prizepicks.com",
}

# PrizePicks NFL fantasy scoring (fumbles lost -1 and 2-pt conversions +2 are not projected; books rarely price them).
SCORING = {"receptions": 1.0, "rec_yds": 0.1, "rush_yds": 0.1, "pass_yds": 0.04, "pass_tds": 4.0, "ints": -1.0, "tds": 6.0}

# Odds API market key -> (stat, model)
MARKETS = {
    "player_receptions": ("receptions", "poisson"),
    "player_reception_yds": ("rec_yds", "lognormal"),
    "player_rush_yds": ("rush_yds", "lognormal"),
    "player_pass_yds": ("pass_yds", "normal"),
    "player_pass_tds": ("pass_tds", "poisson"),
    "player_pass_interceptions": ("ints", "poisson"),
    "player_anytime_td": ("tds", "anytime"),
}
LABELS = {"receptions": "Rec", "rec_yds": "Rec yds", "rush_yds": "Rush yds", "pass_yds": "Pass yds",
          "pass_tds": "Pass TD", "ints": "INT", "tds": "Rush/Rec TD"}

# Spread assumptions used to turn a line + devigged over % into a mean. Tunable.
LOGNORMAL_SIGMA = {"rec_yds": 0.40, "rush_yds": 0.35}   # right skew: mean sits above the median (line)
NORMAL_CV = {"pass_yds": 0.22}                           # sd as a share of the line
ONE_SIDED_VIG = 1.08                                      # anytime TD "Yes" with no "No" price: strip ~8% margin
FANTASY_CV = 0.45                                         # fantasy-score sd ~45% of projection, for the hit %

ODDS_TTL = 20 * 60      # sportsbook props per game (costs credits) — 20 min
PP_TTL = 120            # PrizePicks board — 2 min
EVENTS_TTL = 10 * 60    # free events list

TEAM_ABBR = {
    "Arizona Cardinals": "ARI", "Atlanta Falcons": "ATL", "Baltimore Ravens": "BAL", "Buffalo Bills": "BUF",
    "Carolina Panthers": "CAR", "Chicago Bears": "CHI", "Cincinnati Bengals": "CIN", "Cleveland Browns": "CLE",
    "Dallas Cowboys": "DAL", "Denver Broncos": "DEN", "Detroit Lions": "DET", "Green Bay Packers": "GB",
    "Houston Texans": "HOU", "Indianapolis Colts": "IND", "Jacksonville Jaguars": "JAX", "Kansas City Chiefs": "KC",
    "Las Vegas Raiders": "LV", "Los Angeles Chargers": "LAC", "Los Angeles Rams": "LAR", "Miami Dolphins": "MIA",
    "Minnesota Vikings": "MIN", "New England Patriots": "NE", "New Orleans Saints": "NO", "New York Giants": "NYG",
    "New York Jets": "NYJ", "Philadelphia Eagles": "PHI", "Pittsburgh Steelers": "PIT", "San Francisco 49ers": "SF",
    "Seattle Seahawks": "SEA", "Tampa Bay Buccaneers": "TB", "Tennessee Titans": "TEN", "Washington Commanders": "WAS",
}
ALIAS = {"WSH": "WAS", "JAC": "JAX", "LA": "LAR", "KAN": "KC", "SFO": "SF", "GNB": "GB", "NOR": "NO", "NWE": "NE", "TAM": "TB", "LVR": "LV"}

_events = {"t": 0, "data": []}
_odds = {}
_pp = {"t": 0, "rows": [], "error": None}
quota = {"remaining": None, "used": None}
_sem = asyncio.Semaphore(2)
_N = NormalDist()


def configured():
    return bool(os.environ.get("ODDS_API_KEY"))


def _team(a):
    a = (a or "").upper()
    return ALIAS.get(a, a)


# ---------- math ----------

def implied(american):
    a = float(american)
    return 100 / (a + 100) if a > 0 else -a / (-a + 100)


def devig(over, under):
    """Multiplicative devig of a two-way price -> fair P(over)."""
    po, pu = implied(over), implied(under)
    return po / (po + pu)


def _poisson_over(lam, line):
    """P(X > line) for Poisson(lam)."""
    k = math.floor(line)  # X > 4.5 -> X >= 5; X > 5 -> X >= 6 (push ignored)
    term = cdf = math.exp(-lam)
    for i in range(1, k + 1):
        term *= lam / i
        cdf += term
    return 1 - cdf


def poisson_mean(line, p_over):
    lo, hi = 1e-6, max(50.0, line * 4)
    for _ in range(80):
        mid = (lo + hi) / 2
        if _poisson_over(mid, line) < p_over:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def stat_mean(model, stat, line, p_over):
    p = min(max(p_over, 0.01), 0.99)
    if model == "anytime":
        return -math.log(1 - p)  # expected TDs if TDs ~ Poisson
    if model == "poisson":
        return poisson_mean(line, p)
    if line <= 0:
        return 0.0
    z = _N.inv_cdf(p)  # P(X > line) = p  ->  line sits z sd below the centre
    if model == "lognormal":
        s = LOGNORMAL_SIGMA[stat]
        mu = math.log(line) + s * z
        return math.exp(mu + s * s / 2)
    return line * (1 + NORMAL_CV[stat] * z)


def fantasy_points(stats):
    return sum(SCORING[k] * v for k, v in stats.items())


def hit_prob(proj, line):
    sd = max(2.0, FANTASY_CV * proj)
    return 1 - _N.cdf((line - proj) / sd)


# ---------- data ----------

async def prizepicks_board(force=False):
    """[{player, key, team, opp, position, line, start}] standard NFL Fantasy Score lines."""
    if not force and time.time() - _pp["t"] < PP_TTL and _pp["rows"]:
        return _pp["rows"], _pp["error"]
    try:
        async with httpx.AsyncClient(timeout=20, headers=PP_HEADERS, follow_redirects=True) as c:
            r = await c.get(PP_URL, params={"league_id": PP_NFL_LEAGUE, "per_page": 1000, "single_stat": "true", "game_mode": "pickem"})
        r.raise_for_status()
        d = r.json()
    except (httpx.HTTPError, ValueError) as e:
        code = getattr(getattr(e, "response", None), "status_code", None)
        _pp.update(t=time.time(), error=f"PrizePicks board unavailable ({code or type(e).__name__})")
        logger.warning("PrizePicks fetch failed: %s", e)
        return _pp["rows"], _pp["error"]
    players = {i["id"]: i.get("attributes", {}) for i in d.get("included", []) if i.get("type") == "new_player"}
    rows = []
    for p in d.get("data", []):
        a = p.get("attributes", {})
        if a.get("stat_type") != "Fantasy Score" or (a.get("odds_type") or "standard") != "standard" or a.get("is_promo"):
            continue
        pl = players.get(((p.get("relationships") or {}).get("new_player") or {}).get("data", {}).get("id"), {})
        name = pl.get("display_name") or pl.get("name")
        if not name or pl.get("combo"):
            continue
        rows.append({"player": name, "key": norm_name(name), "team": _team(pl.get("team")), "opp": _team(a.get("description")),
                     "position": pl.get("position"), "line": float(a["line_score"]), "start": a.get("start_time")})
    _pp.update(t=time.time(), rows=rows, error=None)
    return rows, None


async def _get(client, path, params):
    r = await client.get(f"{ODDS_BASE}{path}", params={"apiKey": os.environ["ODDS_API_KEY"], **params})
    if r.headers.get("x-requests-remaining") is not None:
        quota.update(remaining=r.headers.get("x-requests-remaining"), used=r.headers.get("x-requests-used"))
    r.raise_for_status()
    return r.json()


async def events():
    """Upcoming NFL events (free endpoint), with team abbreviations."""
    if not configured():
        return []
    if time.time() - _events["t"] > EVENTS_TTL:
        async with httpx.AsyncClient(timeout=20) as c:
            data = await _get(c, "/events", {})
        _events.update(t=time.time(), data=[{"id": e["id"], "start": e["commence_time"], "away": TEAM_ABBR.get(e["away_team"], e["away_team"]),
                                             "home": TEAM_ABBR.get(e["home_team"], e["home_team"])} for e in data])
    return _events["data"]


async def _event_props(event_id, force=False):
    """{norm_name: {"name", "stats": {stat: mean}, "books": {stat: n}}} for one game (~7 credits per fresh fetch)."""
    hit = _odds.get(event_id)
    if hit and not force and time.time() - hit["t"] < ODDS_TTL:
        return hit
    async with _sem, httpx.AsyncClient(timeout=25) as c:
        d = await _get(c, f"/events/{event_id}/odds", {"regions": "us", "markets": ",".join(MARKETS), "oddsFormat": "american"})
    per = {}  # (player, stat) -> [mean per book]
    names = {}
    for b in d.get("bookmakers", []):
        for m in b.get("markets", []):
            if m.get("key") not in MARKETS:
                continue
            stat, model = MARKETS[m["key"]]
            sides = {}
            for o in m.get("outcomes", []):
                if o.get("description") and o.get("price") is not None:
                    sides.setdefault((norm_name(o["description"]), o.get("point")), {})[o["name"]] = o["price"]
                    names.setdefault(norm_name(o["description"]), o["description"])
            for (pk, point), s in sides.items():
                if model == "anytime":
                    if "Yes" not in s:
                        continue
                    p = devig(s["Yes"], s["No"]) if "No" in s else implied(s["Yes"]) / ONE_SIDED_VIG
                    per.setdefault((pk, stat), []).append(stat_mean(model, stat, 0.5, p))
                elif "Over" in s and "Under" in s and point is not None:
                    per.setdefault((pk, stat), []).append(stat_mean(model, stat, float(point), devig(s["Over"], s["Under"])))
    players = {}
    for (pk, stat), vals in per.items():
        row = players.setdefault(pk, {"name": names[pk], "stats": {}, "books": {}})
        row["stats"][stat] = mean(vals)
        row["books"][stat] = len(vals)
    _odds[event_id] = {"t": time.time(), "players": players, "updated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    return _odds[event_id]


def _project(pp, props):
    """Projection row for one PrizePicks line, or None if the books don't cover the player's main stat."""
    stats = props["stats"]
    qb = (pp.get("position") or "").upper() == "QB" or "pass_yds" in stats
    core = ("pass_yds",) if qb else ("rec_yds", "rush_yds")
    if not any(k in stats for k in core):
        return None
    proj = fantasy_points(stats)
    missing = [LABELS[k] for k in (("pass_yds", "pass_tds", "ints", "rush_yds", "tds") if qb else ("receptions", "rec_yds", "tds"))
               if k not in stats]
    diff = proj - pp["line"]
    p_more = hit_prob(proj, pp["line"])
    return {**{k: pp[k] for k in ("player", "team", "opp", "position", "line", "start")},
            "projection": round(proj, 2), "edge": round(diff, 2), "edge_pct": round(diff / pp["line"], 4) if pp["line"] else None,
            "pick": "More" if diff > 0 else "Less", "hit_pct": round(p_more if diff > 0 else 1 - p_more, 4),
            "breakdown": [{"stat": LABELS[k], "mean": round(v, 2), "points": round(SCORING[k] * v, 2), "books": props["books"][k]}
                          for k, v in sorted(stats.items(), key=lambda kv: -abs(SCORING[kv[0]] * kv[1]))],
            "missing": missing}


async def games():
    """Upcoming NFL games that have PrizePicks Fantasy Score lines (free: no odds credits)."""
    pp, err = await prizepicks_board()
    evs = await events() if configured() else []
    counts = {}
    for r in pp:
        counts[r["team"]] = counts.get(r["team"], 0) + 1
    out = [{**e, "lines": counts.get(e["away"], 0) + counts.get(e["home"], 0)} for e in evs]
    return {"games": [g for g in out if g["lines"]], "prizepicks_error": err, "odds_api": configured(), "quota": quota,
            "credits_per_game": len(MARKETS)}


async def board(event_ids=None, force=False):
    pp, err = await prizepicks_board(force)
    if not configured():
        return {"rows": [], "unmatched": [], "error": "ODDS_API_KEY is not set", "prizepicks_error": err, "quota": quota}
    evs = await events()
    teams = {}
    for r in pp:
        teams.setdefault(r["team"], []).append(r)
    wanted = [e for e in evs if (not event_ids or e["id"] in event_ids) and (e["away"] in teams or e["home"] in teams)]
    res = await asyncio.gather(*(_event_props(e["id"]) for e in wanted), return_exceptions=True)
    rows, unmatched, errors = [], [], []
    for e, props in zip(wanted, res):
        if isinstance(props, Exception):
            errors.append(f"{e['away']}@{e['home']}: {getattr(getattr(props, 'response', None), 'status_code', '') or props}")
            continue
        for pp_row in teams.get(e["away"], []) + teams.get(e["home"], []):
            pr = props["players"].get(pp_row["key"])
            row = _project(pp_row, pr) if pr else None
            if row:
                rows.append({**row, "game": {"id": e["id"], "away": e["away"], "home": e["home"], "start": e["start"]}, "updated": props["updated"]})
            else:
                unmatched.append(pp_row["player"])
    rows.sort(key=lambda r: -abs(r["edge_pct"] or 0))
    return {"rows": rows, "unmatched": sorted(set(unmatched)), "prizepicks_error": err, "error": "; ".join(errors) or None,
            "quota": quota, "games_scanned": len(wanted), "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
