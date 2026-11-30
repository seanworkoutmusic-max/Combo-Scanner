import asyncio
import logging
import time
import httpx
from kalshi import KALSHI_BASE, parse_game_code, norm_name, _f, _fetch_series

logger = logging.getLogger(__name__)

PROP_SERIES = {
    "KXNBAPTS": "Points", "KXNBAREB": "Rebounds", "KXNBAAST": "Assists", "KXNBA3PT": "Made Threes",
    "KXNBARA": "RA (Rebounds + Assists)", "KXNBAPRA": "PRA (Points + Rebounds + Assists)", "KXNBA3D": "Triple Double",
    "KXNBAPR": "PR (Points + Rebounds)", "KXNBAPA": "PA (Points + Assists)",
    "KXNBASTL": "Steals", "KXNBABLK": "Blocks", "KXNBASTOCK": "SB (Steals + Blocks)", "KXNBASTOCKS": "SB (Steals + Blocks)",
    "KXNBAFTM": "Free Throws Made",
}
NFL_PROPS = {
    "KXNFLPASSYDS": "Passing Yards", "KXNFLPASSTDS": "Passing TDs", "KXNFLPASSCOMP": "Pass Completions", "KXNFLPASSATT": "Pass Attempts",
    "KXNFLPASSINT": "Interceptions", "KXNFLRSHYDS": "Rushing Yards", "KXNFLRSHATT": "Rush Attempts", "KXNFLRECYDS": "Receiving Yards",
    "KXNFLREC": "Receptions", "KXNFLRRYDS": "Rush + Rec Yards", "KXNFLTD": "Anytime TD",
}
GAME_SERIES = {
    "nba": {"KXNBAGAME": "Moneyline", "KXNBASPREAD": "Spread", "KXNBATOTAL": "Game Total"},
    "nfl": {"KXNFLGAME": "Moneyline", "KXNFLSPREAD": "Spread", "KXNFLTOTAL": "Game Total"},
}
SPORT_PROPS = {"nba": PROP_SERIES, "nfl": NFL_PROPS}
NFL_TEAMS = {"ARI", "ATL", "BAL", "BUF", "CAR", "CHI", "CIN", "CLE", "DAL", "DEN", "DET", "GB", "HOU", "IND", "JAC", "JAX", "KC", "LV",
             "LAC", "LAR", "LA", "MIA", "MIN", "NE", "NO", "NYG", "NYJ", "PHI", "PIT", "SEA", "SF", "TB", "TEN", "WAS", "WSH"}
ORDER = list(dict.fromkeys([*PROP_SERIES.values(), *NFL_PROPS.values()]))
GAME_ORDER = ["Moneyline", "Spread", "Game Total"]


def sport_of(ticker):
    return "nfl" if ticker.startswith("KXNFL") else "nba"


def _parse(code, sport):
    if sport == "nba":
        return parse_game_code(code)
    info = parse_game_code(code[:7] + "AAABBB")  # reuse the date part
    rest = code[7:]
    for i in range(2, 4):
        if rest[:i] in NFL_TEAMS and rest[i:] in NFL_TEAMS:
            return {"date": info["date"], "teams": [rest[:i], rest[i:]]} if info else None
    return None


def _game_line(label, m, teams):
    """Kalshi game line -> leg with the OddsBlaze lookup key (team for moneyline, team|margin for spread, total for totals)."""
    suffix, strike = m["ticker"].split("-")[-1], m.get("floor_strike")
    team = next((t for t in sorted(teams, key=len, reverse=True) if suffix.startswith(t)), None)
    if label == "Moneyline":
        key = team
    elif label == "Spread":
        key = f"{team}|{strike}"
    else:
        key = strike
    if key is None or (label != "Game Total" and not team):
        return None
    return {"ticker": m["ticker"], "market": label, "threshold": None, "line": strike, "team": team, "ob_key": key,
            "name": m.get("yes_sub_title") or m.get("title"), **_price(m)}


def all_lines(games):
    """Every leg (player props and game lines): (game, player_key, player_name, team, line)."""
    for g in games.values():
        for p in g["players"].values():
            for lines in p["markets"].values():
                for l in lines:
                    yield g, p["key"], p["name"], p["team"], l
        for lines in g.get("game_lines", {}).values():
            for l in lines:
                yield g, "game", l["name"], l["team"] or "", l


def ob_leg(player_key, l):
    """Leg tuple for oddsblaze.sgp_prices."""
    return (player_key, l["market"], ("raw", l["ob_key"]) if player_key == "game" else l["threshold"])
PREFIXES = tuple(f"{s}-" for s in PROP_SERIES)

_cache = {}  # sport -> {"t", "data"}
_combos = {"t": 0, "index": {}, "scanned": 0}


def _price(m):
    return {"yes_bid": _f(m.get("yes_bid_dollars")), "yes_ask": _f(m.get("yes_ask_dollars")),
            "no_bid": _f(m.get("no_bid_dollars")), "no_ask": _f(m.get("no_ask_dollars")),
            "last": _f(m.get("last_price_dollars")), "volume": _f(m.get("volume_fp"))}


async def load_props(ttl=20, sport="nba"):
    hit = _cache.setdefault(sport, {"t": 0, "data": None})
    if hit["data"] and time.time() - hit["t"] < ttl:
        return hit["data"]
    props, lines = SPORT_PROPS[sport], GAME_SERIES[sport]
    series_all = [*props, *lines]
    async with httpx.AsyncClient(timeout=25) as client:
        results = await asyncio.gather(*[_fetch_series(client, s) for s in series_all], return_exceptions=True)
    games = {}
    for series, markets in zip(series_all, results):
        if isinstance(markets, Exception):
            logger.warning("Kalshi series %s failed: %s", series, markets)
            continue
        label = props.get(series) or lines[series]
        for m in markets:
            parts = m["ticker"].split("-")
            code = parts[1] if len(parts) > 2 else None
            info = _parse(code, sport) if code else None
            if not info:
                continue
            g = games.setdefault(code, {"code": code, "sport": sport, **info, "label": f"{info['teams'][0]} vs {info['teams'][1]}", "players": {}, "game_lines": {}})
            if series in lines:
                gl = _game_line(label, m, info["teams"])
                if gl:
                    g["game_lines"].setdefault(label, []).append(gl)
                continue
            name = (m.get("yes_sub_title") or m.get("title") or "").split(":")[0].strip()
            key = norm_name(name)
            team = next((t for t in sorted(info["teams"], key=len, reverse=True) if parts[2].startswith(t)), parts[2][:3])
            p = g["players"].setdefault(key, {"key": key, "name": name, "team": team, "markets": {}})
            strike = m.get("floor_strike")
            if series in ("KXNBA2D", "KXNBA3D") or series == "KXNFLTD" and strike is None:
                strike = None
            p["markets"].setdefault(label, []).append({
                "ticker": m["ticker"], "market": label,
                "threshold": int(strike + 0.5) if strike is not None else None,
                "line": strike, **_price(m),
            })
    for g in games.values():
        for p in g["players"].values():
            for ls in p["markets"].values():
                ls.sort(key=lambda l: l["threshold"] or 0)
        for ls in g["game_lines"].values():
            ls.sort(key=lambda l: (l["team"] or "", l["line"] or 0))
    hit.update(t=time.time(), data=games)
    return games


async def _get_page(client, params):
    for attempt in range(4):
        r = await client.get(f"{KALSHI_BASE}/markets", params=params)
        if r.status_code != 429:
            r.raise_for_status()
            return r.json()
        await asyncio.sleep(2 * (attempt + 1))
    r.raise_for_status()


async def scan_combos(max_pages=60):
    """Index open Kalshi combo markets made only of NBA player-prop YES legs."""
    index, cur, n = {}, None, 0
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            for _ in range(max_pages):
                params = {"mve_filter": "only", "status": "open", "limit": 1000}
                if cur:
                    params["cursor"] = cur
                d = await _get_page(client, params)
                for m in d.get("markets", []):
                    n += 1
                    legs = m.get("mve_selected_legs") or []
                    if not legs or len(legs) > 8:
                        continue
                    if not all(l.get("market_ticker", "").startswith(PREFIXES) and l.get("side") == "yes" for l in legs):
                        continue
                    key = frozenset(l["market_ticker"] for l in legs)
                    index[key] = {"ticker": m["ticker"], "title": m.get("title"), **_price(m)}
                cur = d.get("cursor")
                if not cur:
                    break
                await asyncio.sleep(0.4)
    finally:
        if index:
            _combos.update(t=time.time(), index=index, scanned=n)


async def combo_loop():
    while True:
        try:
            await scan_combos()
        except Exception as e:  # keep the loop alive on network errors
            logger.warning("combo scan failed: %s", e)
        await asyncio.sleep(120)


def find_combo(tickers):
    return _combos["index"].get(frozenset(tickers))


def combo_index_info():
    return {"indexed": len(_combos["index"]), "scanned": _combos["scanned"], "updated": _combos["t"] or None}
