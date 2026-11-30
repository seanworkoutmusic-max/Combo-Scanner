import asyncio
import logging
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from pymongo.errors import DuplicateKeyError

import espn
import kalshi
import sgo

logger = logging.getLogger(__name__)
BREAK_EVEN = 0.5425  # PrizePicks 5/6-pick flex break-even per leg
MIN_EDGE = 0.10


def _prob(a):
    return sgo._prob(a)


def best_side(r):
    """Same rule as the Optimizer board: Fanatics on the same line (devigged if both sides), else the model."""
    f, m = r.get("fanatics"), r.get("model")
    if f and f.get("same_line"):
        fair = f.get("fair_over")
        sides, src = [("Over", fair if fair is not None else _prob(f.get("over"))), ("Under", 1 - fair if fair is not None else _prob(f.get("under")))], "fanatics"
    elif m:
        sides, src = [("Over", m["over"]), ("Under", m["under"])], "model"
    else:
        return None
    sides = [s for s in sides if s[1] is not None]
    if not sides:
        return None
    side, p = max(sides, key=lambda s: s[1])
    return {"side": side, "p": round(p, 4), "edge": round(p - BREAK_EVEN, 4), "source": src}


async def track(db, stat, rows):
    """Lock in every play the first time it shows a 10%+ edge (one record per game + player + stat)."""
    for r in rows:
        b = best_side(r)
        if not b or b["edge"] < MIN_EDGE or not r.get("event_id"):
            continue
        doc = {"key": f"{r['event_id']}|{r['id']}", "stat": stat, "label": sgo.STATS[stat], "player": r["player"], "team": r["team"],
               "game": r["game"], "starts_at": r["starts_at"], "line": r["line"], **b, "proj": (r.get("model") or {}).get("proj"),
               "headshot": r.get("headshot"), "status": "pending", "actual": None, "tracked_at": datetime.now(timezone.utc).isoformat()}
        try:
            await db.pp_tracked.update_one({"key": doc["key"]}, {"$setOnInsert": doc}, upsert=True)
        except DuplicateKeyError:  # another writer locked it first
            pass


async def grade(db):
    """Grade pending picks from ESPN box scores once their game is final."""
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    pending = await db.pp_tracked.find({"status": "pending", "starts_at": {"$lt": cutoff}}, {"_id": 0}).to_list(2000)
    boxes = {}
    for p in pending:
        away, home = p["game"].split(" @ ")
        date = datetime.fromisoformat(p["starts_at"].replace("Z", "+00:00")).astimezone(ZoneInfo("America/New_York")).strftime("%Y%m%d")
        k = (date, away, home)
        if k not in boxes:
            try:
                boxes[k] = await espn.game_box(date, away, home)
            except Exception as e:  # ESPN hiccup: try again next round
                logger.warning("ESPN box %s failed: %s", k, e)
                boxes[k] = None
        box = boxes[k]
        if not box or box["state"] != "post":
            continue
        key = kalshi.norm_name(p["player"])
        if key not in box["players"]:
            if p["starts_at"] < (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat():  # never matched a box score
                await db.pp_tracked.update_one({"key": p["key"]}, {"$set": {"status": "void", "graded_at": datetime.now(timezone.utc).isoformat()}})
            continue
        st = box["players"][key]
        if st is None:
            upd = {"status": "void", "actual": None}
        else:
            v = st[p["stat"]]
            status = "push" if v == p["line"] else "won" if (v > p["line"]) == (p["side"] == "Over") else "lost"
            upd = {"status": status, "actual": v}
        await db.pp_tracked.update_one({"key": p["key"]}, {"$set": {**upd, "graded_at": datetime.now(timezone.utc).isoformat()}})


async def summary(db, stat=None):
    q = {"stat": stat} if stat else {}
    picks = await db.pp_tracked.find(q, {"_id": 0}).sort("starts_at", -1).to_list(5000)
    def rec(ps):
        w, l = sum(p["status"] == "won" for p in ps), sum(p["status"] == "lost" for p in ps)
        return {"won": w, "lost": l, "push": sum(p["status"] == "push" for p in ps), "void": sum(p["status"] == "void" for p in ps),
                "pending": sum(p["status"] == "pending" for p in ps), "hit_rate": round(w / (w + l), 4) if w + l else None,
                "avg_edge": round(sum(p["edge"] for p in ps) / len(ps), 4) if ps else None}
    by_stat = {s: rec([p for p in picks if p["stat"] == s]) for s in sgo.STATS}
    by_side = {s: rec([p for p in picks if p["side"] == s]) for s in ("Over", "Under")}
    return {"summary": rec(picks), "by_stat": by_stat, "by_side": by_side, "picks": picks, "min_edge": MIN_EDGE}


async def loop(db, rows_for):
    """Every 10 minutes: record new 10%+ plays across all stats, then grade finished games."""
    await db.pp_tracked.create_index("key", unique=True)
    await asyncio.sleep(30)
    while True:
        if sgo.configured():
            for stat in sgo.STATS:
                try:
                    await track(db, stat, await rows_for(stat))
                except Exception as e:
                    logger.warning("PrizePicks tracker %s failed: %s", stat, e)
            try:
                await grade(db)
            except Exception as e:
                logger.warning("PrizePicks grading failed: %s", e)
        await asyncio.sleep(600)
