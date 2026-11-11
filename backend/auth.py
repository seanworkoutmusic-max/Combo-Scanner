import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from html import escape

import bcrypt
import jwt
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field

from email_send import send_email

JWT_ALGORITHM = "HS256"
MAX_FAILS, LOCK_MINUTES = 5, 15
_db = {}


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field("", max_length=80)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(min_length=8, max_length=128)


def init(db):
    _db["db"] = db


async def ensure_indexes():
    db = _db["db"]
    await db.users.create_index("email", unique=True)
    await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
    await db.login_attempts.create_index("identifier")


def hash_password(p):
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p, h):
    return bcrypt.checkpw(p.encode(), h.encode())


def _secret():
    return os.environ["JWT_SECRET"]


def _token(user_id, kind, ttl):
    return jwt.encode({"sub": user_id, "type": kind, "exp": datetime.now(timezone.utc) + ttl}, _secret(), algorithm=JWT_ALGORITHM)


def _set_cookies(response, user_id):
    response.set_cookie("access_token", _token(user_id, "access", timedelta(minutes=15)), httponly=True, secure=True, samesite="none", max_age=900, path="/")
    response.set_cookie("refresh_token", _token(user_id, "refresh", timedelta(days=7)), httponly=True, secure=True, samesite="none", max_age=604800, path="/")


def _decode(tok, kind):
    try:
        p = jwt.decode(tok, _secret(), algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Session expired")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid session")
    if p.get("type") != kind:
        raise HTTPException(401, "Invalid session")
    return p["sub"]


async def current_user(request: Request):
    """FastAPI dependency: the signed-in user (access_token cookie, Bearer header fallback) or 401."""
    tok = request.cookies.get("access_token")
    h = request.headers.get("Authorization", "")
    if not tok and h.startswith("Bearer "):
        tok = h[7:]
    if not tok:
        raise HTTPException(401, "Not signed in")
    u = await _db["db"].users.find_one({"user_id": _decode(tok, "access")}, {"_id": 0, "password_hash": 0})
    if not u:
        raise HTTPException(401, "User not found")
    return u


def public_user(u):
    k = u.get("kalshi") or {}
    return {"user_id": u["user_id"], "email": u["email"], "name": u.get("name", ""), "picture": u.get("picture"),
            "kalshi_linked": bool(k.get("key_id")), "kalshi_key_hint": (k.get("key_id") or "")[-4:] or None}


async def _claim_legacy_bets(user_id):
    """The first account ever signed in inherits bets tracked before accounts existed."""
    db = _db["db"]
    if await db.meta.find_one_and_update({"_id": "legacy_bets"}, {"$setOnInsert": {"owner": user_id}}, upsert=True) is None:
        await db.bets.update_many({"user_id": {"$exists": False}}, {"$set": {"user_id": user_id}})


def _app_url(request: Request):
    # the reset link points back at the same host this request came in on (this app's own domain)
    host = request.headers.get("x-forwarded-host") or request.headers["host"]
    return f"https://{host.split(',')[0].strip()}"


async def _send_reset(request, u, first_time=False):
    db = _db["db"]
    tok = secrets.token_urlsafe(32)
    await db.password_reset_tokens.insert_one({"token": tok, "user_id": u["user_id"], "used": False,
                                               "expires_at": datetime.now(timezone.utc) + timedelta(hours=1)})
    brand = escape(os.environ["EMAIL_FROM_NAME"])
    link = f"{_app_url(request)}/reset-password?token={tok}"
    action = "set a password for" if first_time else "reset the password for"
    html = (f'<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#111">'
            f'<p>Hi {escape(u.get("name") or "there")},</p>'
            f'<p>Someone asked to {action} your {brand} account. Click the button below to choose a new password. The link works once and expires in 1 hour.</p>'
            f'<p><a href="{escape(link)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Choose a new password</a></p>'
            f'<p style="font-size:13px;color:#555">If you didn\'t ask for this, you can ignore this email and nothing will change.</p>'
            f'<p style="font-size:12px;color:#888">Sent by {brand}. We never ask for your password by email.</p></td></tr></table>')
    await send_email(to=u["email"], subject=f"Choose a new {brand} password", html=html)


router = APIRouter(prefix="/api/auth")


@router.post("/register")
async def register(body: RegisterIn, request: Request, response: Response):
    db = _db["db"]
    email = body.email.lower()
    u = await db.users.find_one({"email": email}, {"_id": 0})
    if u and u.get("password_hash"):
        raise HTTPException(400, "An account with this email already exists. Sign in instead.")
    if u:  # older account without a password: prove the email is theirs before attaching one
        await _send_reset(request, u, first_time=True)
        return {"claim_sent": True}
    u = {"user_id": f"user_{uuid.uuid4().hex[:12]}", "email": email, "name": body.name.strip(), "picture": None,
         "password_hash": hash_password(body.password), "created_at": datetime.now(timezone.utc).isoformat()}
    await db.users.insert_one(dict(u))
    await _claim_legacy_bets(u["user_id"])
    _set_cookies(response, u["user_id"])
    return public_user(u)


@router.post("/login")
async def login(body: LoginIn, request: Request, response: Response):
    db = _db["db"]
    email = body.email.lower()
    ip = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip() or (request.client.host if request.client else "?")
    ident = f"{ip}:{email}"
    a = await db.login_attempts.find_one({"identifier": ident}, {"_id": 0})
    now = datetime.now(timezone.utc)
    lock = a and a.get("locked_until")
    if lock and (lock if lock.tzinfo else lock.replace(tzinfo=timezone.utc)) > now:
        raise HTTPException(429, f"Too many failed attempts. Try again in {LOCK_MINUTES} minutes.")
    u = await db.users.find_one({"email": email}, {"_id": 0})
    if not u or not u.get("password_hash") or not verify_password(body.password, u["password_hash"]):
        fails = (a or {}).get("count", 0) + 1 if not lock else 1
        await db.login_attempts.update_one({"identifier": ident}, {"$set": {
            "count": fails, "locked_until": now + timedelta(minutes=LOCK_MINUTES) if fails >= MAX_FAILS else None}}, upsert=True)
        if u and not u.get("password_hash"):
            raise HTTPException(401, "This account doesn't have a password yet. Use Forgot password to set one.")
        raise HTTPException(401, "Wrong email or password")
    await db.login_attempts.delete_one({"identifier": ident})
    await _claim_legacy_bets(u["user_id"])
    _set_cookies(response, u["user_id"])
    return public_user(u)


@router.post("/refresh")
async def refresh(request: Request, response: Response):
    tok = request.cookies.get("refresh_token")
    if not tok:
        raise HTTPException(401, "Not signed in")
    uid = _decode(tok, "refresh")
    u = await _db["db"].users.find_one({"user_id": uid}, {"_id": 0, "password_hash": 0})
    if not u:
        raise HTTPException(401, "User not found")
    _set_cookies(response, uid)
    return public_user(u)


@router.get("/me")
async def me(request: Request):
    return public_user(await current_user(request))


@router.post("/logout")
async def logout(response: Response):
    for c in ("access_token", "refresh_token"):
        response.delete_cookie(c, path="/", secure=True, samesite="none")
    return {"ok": True}


@router.post("/forgot-password")
async def forgot(body: ForgotIn, request: Request):
    u = await _db["db"].users.find_one({"email": body.email.lower()}, {"_id": 0})
    if u:
        await _send_reset(request, u, first_time=not u.get("password_hash"))
    return {"ok": True}  # same answer either way, so emails can't be probed


@router.post("/reset-password")
async def reset(body: ResetIn, response: Response):
    db = _db["db"]
    t = await db.password_reset_tokens.find_one({"token": body.token}, {"_id": 0})
    exp = t and t["expires_at"]
    if not t or t["used"] or (exp if exp.tzinfo else exp.replace(tzinfo=timezone.utc)) < datetime.now(timezone.utc):
        raise HTTPException(400, "This link has expired or was already used. Ask for a new one.")
    await db.users.update_one({"user_id": t["user_id"]}, {"$set": {"password_hash": hash_password(body.password)}})
    await db.password_reset_tokens.update_one({"token": body.token}, {"$set": {"used": True}})
    u = await db.users.find_one({"user_id": t["user_id"]}, {"_id": 0, "password_hash": 0})
    await _claim_legacy_bets(u["user_id"])
    _set_cookies(response, u["user_id"])
    return public_user(u)
