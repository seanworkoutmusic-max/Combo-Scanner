import uuid
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

SESSION_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"
_db = {}


class SessionIn(BaseModel):
    session_id: str


def init(db):
    _db["db"] = db


def _token(request: Request):
    tok = request.cookies.get("session_token")
    if not tok:
        h = request.headers.get("Authorization", "")
        tok = h[7:] if h.startswith("Bearer ") else None
    return tok


async def current_user(request: Request):
    """FastAPI dependency: the signed-in user (cookie first, Bearer header fallback) or 401."""
    db = _db["db"]
    tok = _token(request)
    s = tok and await db.user_sessions.find_one({"session_token": tok}, {"_id": 0})
    if not s:
        raise HTTPException(401, "Not signed in")
    exp = s["expires_at"]
    if isinstance(exp, str):
        exp = datetime.fromisoformat(exp)
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(401, "Session expired")
    u = await db.users.find_one({"user_id": s["user_id"]}, {"_id": 0})
    if not u:
        raise HTTPException(401, "User not found")
    return u


def public_user(u):
    k = u.get("kalshi") or {}
    return {"user_id": u["user_id"], "email": u["email"], "name": u.get("name", ""), "picture": u.get("picture"),
            "kalshi_linked": bool(k.get("key_id")), "kalshi_key_hint": (k.get("key_id") or "")[-4:] or None}


router = APIRouter(prefix="/api/auth")


@router.post("/session")
async def session(body: SessionIn, response: Response):
    db = _db["db"]
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(SESSION_URL, headers={"X-Session-ID": body.session_id})
    if r.status_code != 200:
        raise HTTPException(401, "Sign-in failed, please try again")
    d = r.json()
    u = await db.users.find_one({"email": d["email"]}, {"_id": 0})
    if u:
        await db.users.update_one({"user_id": u["user_id"]}, {"$set": {"name": d.get("name", ""), "picture": d.get("picture")}})
    else:
        u = {"user_id": f"user_{uuid.uuid4().hex[:12]}", "email": d["email"], "name": d.get("name", ""), "picture": d.get("picture"),
             "created_at": datetime.now(timezone.utc).isoformat()}
        await db.users.insert_one(dict(u))
    # the first Google account to sign in inherits bets tracked before accounts existed
    if await db.meta.find_one_and_update({"_id": "legacy_bets"}, {"$setOnInsert": {"owner": u["user_id"]}}, upsert=True) is None:
        await db.bets.update_many({"user_id": {"$exists": False}}, {"$set": {"user_id": u["user_id"]}})
    await db.user_sessions.insert_one({"user_id": u["user_id"], "session_token": d["session_token"],
                                       "expires_at": datetime.now(timezone.utc) + timedelta(days=7), "created_at": datetime.now(timezone.utc)})
    response.set_cookie("session_token", d["session_token"], max_age=7 * 86400, path="/", httponly=True, secure=True, samesite="none")
    return public_user(await db.users.find_one({"user_id": u["user_id"]}, {"_id": 0}))


@router.get("/me")
async def me(request: Request):
    return public_user(await current_user(request))


@router.post("/logout")
async def logout(request: Request, response: Response):
    tok = _token(request)
    if tok:
        await _db["db"].user_sessions.delete_one({"session_token": tok})
    response.delete_cookie("session_token", path="/", secure=True, samesite="none")
    return {"ok": True}
