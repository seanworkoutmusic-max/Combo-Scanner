import os
from typing import List

import httpx
from cryptography.fernet import Fernet
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import kalshi_auth
from auth import current_user, public_user


class LinkIn(BaseModel):
    key_id: str = Field(min_length=8, max_length=200)
    private_key: str = Field(min_length=40, max_length=10000)


class BetIn(BaseModel):
    tickers: List[str] = Field(min_length=2, max_length=10)
    dollars: float = Field(gt=0, le=5000)
    max_price: float = Field(gt=0, lt=1)


def _fernet():
    return Fernet(os.environ["KALSHI_LINK_SECRET"].encode())


async def _parse(pem):
    return kalshi_auth.parse_key(pem)


def make_router(db):
    r = APIRouter(prefix="/kalshi")

    def creds(u):
        k = u.get("kalshi") or {}
        if not k.get("key_id"):
            raise HTTPException(400, "Link your Kalshi account first (Account page)")
        return k["key_id"], kalshi_auth.parse_key(_fernet().decrypt(k["pem"].encode()).decode())

    async def _guard(coro):
        try:
            return await coro
        except kalshi_auth.KalshiAuthError as e:
            raise HTTPException(400, str(e))
        except httpx.HTTPError as e:
            raise HTTPException(502, f"Kalshi unavailable: {e}")

    @r.get("/account")
    async def account(u=Depends(current_user)):
        out = public_user(u)
        if out["kalshi_linked"]:
            try:
                out["balance"] = await kalshi_auth.balance(creds(u))
            except (kalshi_auth.KalshiAuthError, httpx.HTTPError) as e:
                out["balance_error"] = str(e)
        return out

    @r.get("/portfolio")
    async def portfolio(u=Depends(current_user)):
        return await _guard(kalshi_auth.portfolio(creds(u)))

    @r.post("/link")
    async def link(body: LinkIn, u=Depends(current_user)):
        c = (body.key_id.strip(), await _guard(_parse(body.private_key)))
        bal = await _guard(kalshi_auth.balance(c))  # proves the key works before saving it
        await db.users.update_one({"user_id": u["user_id"]}, {"$set": {"kalshi": {
            "key_id": c[0], "pem": _fernet().encrypt(body.private_key.strip().encode()).decode()}}})
        return {**public_user({**u, "kalshi": {"key_id": c[0]}}), "balance": bal}

    @r.delete("/link")
    async def unlink(u=Depends(current_user)):
        await db.users.update_one({"user_id": u["user_id"]}, {"$unset": {"kalshi": ""}})
        return {"ok": True}

    @r.post("/bet")
    async def bet(body: BetIn, u=Depends(current_user)):
        res = await _guard(kalshi_auth.place_combo_bet(creds(u), body.tickers, body.dollars, body.max_price))
        await db.kalshi_orders.insert_one({"user_id": u["user_id"], **body.model_dump(), **res})
        return {k: v for k, v in res.items() if k != "_id"}

    return r
