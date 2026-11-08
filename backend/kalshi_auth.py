import asyncio
import base64
import os
import time
import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, ed25519
from kalshi import KALSHI_BASE

COLLECTION = "KXMVECROSSCATEGORY-R"
_key = {"pem": None, "obj": None}
_quotes = {}


class KalshiAuthError(Exception):
    pass


def configured():
    return bool(os.environ.get("KALSHI_API_KEY_ID", "").strip() and os.environ.get("KALSHI_PRIVATE_KEY", "").strip())


def parse_key(pem):
    pem = pem.strip().replace("\\n", "\n")
    try:
        if "-----BEGIN" in pem:
            return serialization.load_pem_private_key(pem.encode(), password=None)
        return serialization.load_der_private_key(base64.b64decode("".join(pem.split())), password=None)  # bare base64 body
    except (ValueError, TypeError) as e:
        raise KalshiAuthError("That private key couldn't be read. Paste the whole key file, including the BEGIN and END lines.") from e


def _private_key():
    pem = os.environ.get("KALSHI_PRIVATE_KEY", "").strip()
    if _key["pem"] != pem:
        _key.update(pem=pem, obj=parse_key(pem))
    return _key["obj"]


def _headers(method, path, creds=None):
    ts = str(int(time.time() * 1000))
    msg = f"{ts}{method}/trade-api/v2{path}".encode()
    key = creds[1] if creds else _private_key()
    if isinstance(key, ed25519.Ed25519PrivateKey):
        sig = key.sign(msg)
    else:
        sig = key.sign(msg, padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=padding.PSS.DIGEST_LENGTH), hashes.SHA256())
    return {"KALSHI-ACCESS-KEY": creds[0] if creds else os.environ["KALSHI_API_KEY_ID"].strip(), "KALSHI-ACCESS-SIGNATURE": base64.b64encode(sig).decode(),
            "KALSHI-ACCESS-TIMESTAMP": ts, "Content-Type": "application/json"}


async def _call(client, method, path, creds=None, **kw):
    r = await client.request(method, f"{KALSHI_BASE}{path}", headers=_headers(method, path.split("?")[0], creds), **kw)
    if r.status_code == 401:
        raise KalshiAuthError("Kalshi rejected the API key (401). Check the key ID and private key.")
    if r.status_code >= 400:
        raise KalshiAuthError(f"Kalshi {method} {path.split('?')[0]} failed ({r.status_code}): {r.text[:200]}")
    return r.json() if r.content else {}


def _f(v):
    return float(v) if v not in (None, "") else None


async def live_combo_quote(tickers, contracts=10, wait=6.0, target_dollars=None):
    """Create the combo market, ask market makers for a quote (RFQ), read it, then cancel. Never accepts a quote."""
    key = (frozenset(tickers), target_dollars)
    hit = _quotes.get(key)
    if hit and time.time() - hit["t"] < 30:
        return hit["data"]
    legs = [{"market_ticker": t, "event_ticker": "-".join(t.split("-")[:2]), "side": "yes"} for t in tickers]
    size = {"target_cost_dollars": f"{target_dollars:.2f}"} if target_dollars else {"contracts_fp": str(contracts)}
    async with httpx.AsyncClient(timeout=20) as client:
        created = await _call(client, "POST", f"/multivariate_event_collections/{COLLECTION}",
                              json={"selected_markets": legs, "with_market_payload": True})
        mt = created["market_ticker"]
        market = created.get("market") or {}
        rfq = await _call(client, "POST", "/communications/rfqs",
                          json={"market_ticker": mt, **size, "rest_remainder": False, "replace_existing": True})
        quotes, polls, deadline = [], 0, time.time() + wait
        try:
            while time.time() < deadline:
                await asyncio.sleep(1.0)
                polls += 1
                quotes = (await _call(client, "GET", f"/communications/quotes?rfq_id={rfq['id']}&rfq_user_filter=self")).get("quotes", [])
                quotes = [q for q in quotes if q.get("status") == "open" and _f(q.get("no_bid_dollars"))]
                if len(quotes) >= 3 and polls >= 2:
                    break
        finally:
            try:
                await _call(client, "DELETE", f"/communications/rfqs/{rfq['id']}")
            except KalshiAuthError:
                pass
    def _size(q, price):
        n = _f(q.get("no_contracts_fp")) or _f(q.get("contracts_fp"))
        if n:
            return n
        return round(target_dollars / (price + 0.07 * price * (1 - price)), 2) if target_dollars else float(contracts)

    ladder = sorted(
        ({"price": round(1 - _f(q["no_bid_dollars"]), 4),
          "contracts": _size(q, 1 - _f(q["no_bid_dollars"]))} for q in quotes),
        key=lambda x: x["price"])
    book_ask = _f(market.get("yes_ask_dollars"))
    data = {"market_ticker": mt, "yes_price": ladder[0]["price"] if ladder else None, "quotes": len(quotes), "ladder": ladder,
            "size": size, "book_yes_ask": book_ask if book_ask and 0 < book_ask < 1 else None, "fetched_at": time.time()}
    if quotes:
        _quotes[key] = {"t": time.time(), "data": data}
    return data


async def balance(creds):
    async with httpx.AsyncClient(timeout=15) as client:
        d = await _call(client, "GET", "/portfolio/balance", creds)
    return d.get("balance", 0) / 100


async def place_combo_bet(creds, tickers, dollars, max_price):
    """Buy YES on a combo with the user's own key: RFQ for `dollars`, take the best quote only if it's no worse than max_price."""
    legs = [{"market_ticker": t, "event_ticker": "-".join(t.split("-")[:2]), "side": "yes"} for t in tickers]
    async with httpx.AsyncClient(timeout=20) as client:
        mt = (await _call(client, "POST", f"/multivariate_event_collections/{COLLECTION}", creds,
                          json={"selected_markets": legs, "with_market_payload": False}))["market_ticker"]
        rfq = await _call(client, "POST", "/communications/rfqs", creds,
                          json={"market_ticker": mt, "target_cost_dollars": f"{dollars:.2f}", "rest_remainder": False, "replace_existing": True})
        rid, best, deadline, state, tried, price = rfq["id"], None, time.time() + 12, "open", set(), None
        quotes_path = f"/communications/quotes?rfq_id={rid}&rfq_user_filter=self"
        try:
            # quotes expire within seconds, so take the best one the moment it shows up; retry on a fresh quote if it lapses
            while time.time() < deadline and state == "open":
                await asyncio.sleep(0.4)
                try:
                    got = (await _call(client, "GET", quotes_path, creds)).get("quotes", [])
                except KalshiAuthError as e:
                    if "(429)" in str(e):
                        await asyncio.sleep(1)
                        continue
                    raise
                qs = [q for q in got
                      if q.get("status") == "open" and _f(q.get("no_bid_dollars")) and q["id"] not in tried]
                if not qs:
                    continue
                best = min(qs, key=lambda q: 1 - _f(q["no_bid_dollars"]))
                price = round(1 - _f(best["no_bid_dollars"]), 4)
                if price > max_price + 0.0005:
                    return {"status": "price_changed", "price": price, "market_ticker": mt}
                tried.add(best["id"])
                try:
                    await _call(client, "PUT", f"/communications/rfqs/{rid}/quotes/{best['id']}/accept", creds, json={"accepted_side": "no"})  # hitting the maker's NO bid = we buy YES at 1 - no_bid
                    state = "accepted"
                except KalshiAuthError as e:
                    if "expired" not in str(e) and "not_found" not in str(e):
                        raise
            if state == "open":
                return {"status": "no_quotes" if not tried else "expired", "market_ticker": mt}
            deadline = time.time() + 30
            while time.time() < deadline and state not in ("executed", "cancelled", "expired", "rejected"):
                await asyncio.sleep(1.5)
                q = next((q for q in (await _call(client, "GET", quotes_path, creds)).get("quotes", []) if q["id"] == best["id"]), None)
                state = (q or {}).get("status", state)
            contracts = _f(best.get("no_contracts_fp")) or _f(best.get("contracts_fp"))
            return {"status": state, "price": price, "contracts": contracts, "cost": round(contracts * price, 2) if contracts else dollars,
                    "market_ticker": mt}
        finally:
            if state in ("open", "executed"):  # never cancel an RFQ whose accepted quote is still settling
                try:
                    await _call(client, "DELETE", f"/communications/rfqs/{rid}", creds)
                except KalshiAuthError:
                    pass
