from datetime import datetime, timedelta, timezone
from typing import List, Literal, Optional
from zoneinfo import ZoneInfo
import logging

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import espn
import kalshi
from auth import current_user
from bets import BaseDocument

logger = logging.getLogger(__name__)
ET = ZoneInfo("America/New_York")
POWER = {2: 3, 3: 6, 4: 10, 5: 20, 6: 37.5}
FLEX = {3: {3: 3, 2: 1}, 4: {4: 6, 3: 1.5}, 5: {5: 10, 4: 2, 3: 0.4}, 6: {6: 25, 5: 2, 4: 0.4}}
LegStatus = Literal["pending", "won", "lost", "push", "void"]


class SlipLeg(BaseModel):
    player: str
    team: Optional[str] = None
    game: str = Field(pattern=r"^[A-Z]{2,4} @ [A-Z]{2,4}$")
    starts_at: datetime
    stat: Literal["fieldGoalsAttempted", "threePointersAttempted", "twoPointersAttempted", "fieldGoalsMade"]
    short: str
    side: Literal["Over", "Under"]
    line: float
    p: float
    token: str
    headshot: Optional[str] = None
    status: LegStatus = "pending"
    actual: Optional[float] = None


class SlipIn(BaseModel):
    kind: Literal["power", "flex"]
    n: int = Field(ge=2, le=6)
    ev: float
    stake: float = Field(gt=0, le=100000)
    link: str
    legs: List[SlipLeg]


class Slip(BaseDocument, SlipIn):
    user_id: str
    status: Literal["pending", "won", "lost", "void"] = "pending"
    payout: Optional[float] = None
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


def settle(s):
    """Payout once every leg is graded; void/push legs drop out and the slip shrinks like on PrizePicks."""
    if any(l["status"] == "pending" for l in s["legs"]):
        return None
    live = [l for l in s["legs"] if l["status"] in ("won", "lost")]
    hits = sum(l["status"] == "won" for l in live)
    n = len(live)
    if n < 2:
        return "void", s["stake"]
    table = FLEX.get(n) if s["kind"] == "flex" and n >= 3 else {n: POWER[n]}
    payout = round(s["stake"] * table.get(hits, 0), 2)
    return ("won" if payout >= s["stake"] else "lost"), payout


async def grade_user(col, user_id):
    pending = await col.find({"user_id": user_id, "status": "pending"}).to_list(500)
    boxes, graded = {}, 0
    for s in pending:
        changed = False
        for l in s["legs"]:
            if l["status"] != "pending":
                continue
            away, home = l["game"].split(" @ ")
            starts = l["starts_at"] if isinstance(l["starts_at"], datetime) else datetime.fromisoformat(str(l["starts_at"]).replace("Z", "+00:00"))
            if starts.tzinfo is None:
                starts = starts.replace(tzinfo=timezone.utc)
            date = starts.astimezone(ET).strftime("%Y%m%d")
            k = (date, away, home)
            if k not in boxes:
                try:
                    boxes[k] = await espn.game_box(date, away, home)
                except Exception as e:  # ESPN hiccup: retry next time
                    logger.warning("ESPN box %s failed: %s", k, e)
                    boxes[k] = None
            box = boxes[k]
            if not box or box["state"] != "post":
                continue
            st = box["players"].get(kalshi.norm_name(l["player"]))
            if st is None:
                l["status"] = "void"
            else:
                v = st.get(l["stat"])
                if v is None:
                    continue
                l["actual"] = v
                l["status"] = "push" if v == l["line"] else "won" if (v > l["line"]) == (l["side"] == "Over") else "lost"
            changed = True
        if changed:
            res = settle(s)
            upd = {"legs": s["legs"]}
            if res:
                upd.update(status=res[0], payout=res[1])
                graded += 1
            await col.update_one({"_id": s["_id"]}, {"$set": upd})
    return graded


def make_router(db):
    r = APIRouter(prefix="/pp-slips")
    col = db.pp_slips

    @r.get("")
    async def list_slips(u=Depends(current_user)):
        """Your slips since today's 6am ET reset, plus anything still pending."""
        start = (datetime.now(ET) - timedelta(hours=6)).replace(hour=6, minute=0, second=0, microsecond=0).astimezone(timezone.utc).isoformat()
        docs = await col.find({"user_id": u["user_id"], "$or": [{"created_at": {"$gte": start}}, {"status": "pending"}]}).sort("created_at", -1).to_list(500)
        return [Slip.from_mongo(d).model_dump() for d in docs]

    @r.post("")
    async def add_slip(s: SlipIn, u=Depends(current_user)):
        if len(s.legs) != s.n:
            raise HTTPException(400, "Leg count doesn't match slip size")
        tokens = sorted(l.token for l in s.legs)
        for d in await col.find({"user_id": u["user_id"], "status": "pending"}, {"legs.token": 1}).to_list(500):
            if sorted(l["token"] for l in d["legs"]) == tokens:
                raise HTTPException(409, "This slip is already tracked")
        slip = Slip(**s.model_dump(), user_id=u["user_id"])
        res = await col.insert_one(slip.to_mongo())
        slip.id = str(res.inserted_id)
        return slip.model_dump()

    @r.post("/grade")
    async def grade(u=Depends(current_user)):
        return {"graded": await grade_user(col, u["user_id"])}

    @r.delete("/{slip_id}")
    async def delete_slip(slip_id: str, u=Depends(current_user)):
        if not ObjectId.is_valid(slip_id):
            raise HTTPException(404, "Slip not found")
        res = await col.delete_one({"_id": ObjectId(slip_id), "user_id": u["user_id"]})
        if not res.deleted_count:
            raise HTTPException(404, "Slip not found")
        return {"ok": True}

    return r
