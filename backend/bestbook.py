import asyncio
import logging
import os
import time

import httpx

import kalshi

logger = logging.getLogger(__name__)
API = "https://api.bestbook.app/v1"
ONE_WAY_HOLD = 0.07  # assumed Fanatics margin on one-way alt props
_cache = {}


def configured():
    return bool(os.environ.get("BESTBOOK_API_KEY"))


def _prob(a):
    return 100 / (a + 100) if a > 0 else -a / (-a + 100)


async def fanatics_lines(market="player_field_goals"):
    """(player key, line) -> {"over": american, "under": american|None} for Fanatics full-game lines on upcoming NBA games."""
    hit = _cache.get(market)
    if hit and time.time() - hit["t"] < 300:
        return hit["data"]
    headers = {"Authorization": f"Bearer {os.environ['BESTBOOK_API_KEY']}"}
    out = {}
    async with httpx.AsyncClient(timeout=30, headers=headers) as c:
        r = await c.get(f"{API}/events", params={"league": "nba"})
        r.raise_for_status()
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        events = [e["id"] for e in r.json().get("events", []) if (e.get("start") or "") > now]
        res = await asyncio.gather(*(c.get(f"{API}/events/{e}/lines") for e in events), return_exceptions=True)
    for resp in res:
        if isinstance(resp, Exception) or resp.status_code != 200:
            logger.warning("Bestbook lines failed: %s", resp if isinstance(resp, Exception) else resp.status_code)
            continue
        for ln in resp.json().get("lines", []):
            parts = ln["id"].split("/")
            if len(parts) < 3 or parts[1] != market or parts[2] != "full" or not ln.get("player"):
                continue
            fan = {p["side"]: p["american"] for p in ln.get("prices", []) if p.get("book") == "fan" and p.get("american") is not None}
            if fan.get("yes") is not None:
                out[(kalshi.norm_name(ln["player"]["name"]), float(ln["line"]))] = {"over": fan["yes"], "under": fan.get("no")}
    _cache[market] = {"t": time.time(), "data": out}
    return out


def fanatics_for(lines, player, pp_line):
    """Fanatics odds on the PrizePicks line, devigged (two-way) or with an assumed margin removed (one-way)."""
    f = lines.get((kalshi.norm_name(player), float(pp_line)))
    if not f:
        return None
    po = _prob(f["over"])
    if f["under"] is not None:
        pu = _prob(f["under"])
        fair = po / (po + pu)
    else:
        fair = po / (1 + ONE_WAY_HOLD)
    fmt = lambda a: f"+{a}" if a > 0 else str(a)
    return {"line": float(pp_line), "over": fmt(f["over"]), "under": fmt(f["under"]) if f["under"] is not None else None,
            "fair_over": round(fair, 4), "same_line": True, "one_way": f["under"] is None, "source": "bestbook"}
