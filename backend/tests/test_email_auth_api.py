# Email/password JWT auth tests (iteration 25): register, login, lockout, refresh, me, logout,
# forgot/reset password, legacy no-password claim, per-account bets isolation, 401 gate.
# Creates throwaway TEST_ users in mongo and removes them (by user_id/email) at the end.
import os
import subprocess
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
TEST_EMAIL, TEST_PW = "test.user@example.com", "TestPass123!"
CREATED_EMAILS = []


def mongo(js):
    return subprocess.run(["mongosh", "test_database", "--quiet", "--eval", js], capture_output=True, text=True, timeout=30).stdout.strip()


def new_email(tag):
    e = f"test_{tag}_{uuid.uuid4().hex[:8]}@example.com"
    CREATED_EMAILS.append(e)
    return e


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for e in CREATED_EMAILS:
        mongo(f"""const u=db.users.findOne({{email:'{e}'}}); if(u){{db.bets.deleteMany({{user_id:u.user_id}}); db.password_reset_tokens.deleteMany({{user_id:u.user_id}}); db.users.deleteOne({{user_id:u.user_id}});}} db.login_attempts.deleteMany({{identifier:{{$regex:'{e}$'}}}});""")


def register(email, pw="GoodPass123!", name="TEST_User"):
    x = requests.Session()
    r = x.post(f"{API}/auth/register", json={"email": email, "password": pw, "name": name}, timeout=30)
    return x, r


# --- gate ---
@pytest.mark.parametrize("path", ["/status", "/bets", "/scanner/games", "/kalshi/account", "/auth/me"])
def test_signed_out_401(path):
    assert requests.get(f"{API}{path}", timeout=30).status_code == 401


# --- register ---
def test_register_new_signs_in_and_me_works():
    e = new_email("reg")
    x, r = register(e)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["email"] == e and d["name"] == "TEST_User" and d["kalshi_linked"] is False
    assert "access_token" in x.cookies and "refresh_token" in x.cookies
    me = x.get(f"{API}/auth/me", timeout=15)
    assert me.status_code == 200 and me.json()["user_id"] == d["user_id"]
    # new account has empty bets
    b = x.get(f"{API}/bets", timeout=30)
    assert b.status_code == 200
    body = b.json()
    items = body if isinstance(body, list) else body.get("bets", body)
    assert len(items) == 0, body


def test_register_short_password_422():
    _, r = register(new_email("short"), pw="abc1234")
    assert r.status_code == 422


def test_register_existing_password_account_400():
    _, r = register(TEST_EMAIL)
    assert r.status_code == 400 and "already exists" in r.json()["detail"]


def test_register_uppercase_duplicate_blocked():
    e = new_email("case")
    register(e)
    _, r = register(e.upper())
    assert r.status_code == 400


def test_register_legacy_no_password_claim():
    e = new_email("legacy")
    mongo(f"db.users.insertOne({{user_id:'legacy_{uuid.uuid4().hex[:6]}', email:'{e}', name:'Legacy'}})")
    x, r = register(e)
    print("legacy claim:", r.status_code, r.text)
    assert r.status_code in (200, 503)
    if r.status_code == 200:
        assert r.json() == {"claim_sent": True}
    else:
        assert r.json()["detail"] == "Email is temporarily unavailable"
    assert "access_token" not in x.cookies
    # no password must have been attached
    assert mongo(f"print(!!db.users.findOne({{email:'{e}'}}).password_hash)") == "false"
    # login to no-password account
    r2 = requests.post(f"{API}/auth/login", json={"email": e, "password": "whatever1"}, timeout=15)
    assert r2.status_code == 401


# --- login ---
def test_login_ok_and_refresh_and_logout():
    x = requests.Session()
    r = x.post(f"{API}/auth/login", json={"email": TEST_EMAIL, "password": TEST_PW}, timeout=15)
    assert r.status_code == 200 and r.json()["email"] == TEST_EMAIL
    old = x.cookies.get("access_token")
    assert x.get(f"{API}/status", timeout=30).status_code == 200
    import time; time.sleep(1.1)
    rr = x.post(f"{API}/auth/refresh", timeout=15)
    assert rr.status_code == 200 and rr.json()["email"] == TEST_EMAIL
    assert x.cookies.get("access_token") and x.cookies.get("access_token") != old
    # refresh token can't be used as access token
    y = requests.Session()
    y.headers["Authorization"] = f"Bearer {x.cookies.get('refresh_token')}"
    assert y.get(f"{API}/auth/me", timeout=15).status_code == 401
    # bearer access token works
    z = requests.Session()
    z.headers["Authorization"] = f"Bearer {x.cookies.get('access_token')}"
    assert z.get(f"{API}/auth/me", timeout=15).status_code == 200
    lo = x.post(f"{API}/auth/logout", timeout=15)
    assert lo.status_code == 200
    assert "access_token" not in x.cookies
    assert x.get(f"{API}/auth/me", timeout=15).status_code == 401


def test_refresh_without_cookie_401():
    assert requests.post(f"{API}/auth/refresh", timeout=15).status_code == 401


def test_login_wrong_password():
    r = requests.post(f"{API}/auth/login", json={"email": new_email("nouser"), "password": "nope12345"}, timeout=15)
    assert r.status_code == 401 and r.json()["detail"] == "Wrong email or password"


def test_lockout_after_5_fails():
    e = new_email("lock")
    register(e)
    codes = [requests.post(f"{API}/auth/login", json={"email": e, "password": "badbadbad"}, timeout=15).status_code for _ in range(5)]
    assert codes == [401] * 5, codes
    r = requests.post(f"{API}/auth/login", json={"email": e, "password": "GoodPass123!"}, timeout=15)
    assert r.status_code == 429, r.text
    assert "15 minutes" in r.json()["detail"]


# --- forgot / reset ---
def test_forgot_unknown_email_ok():
    r = requests.post(f"{API}/auth/forgot-password", json={"email": new_email("unk")}, timeout=15)
    assert r.status_code == 200 and r.json() == {"ok": True}


def test_forgot_known_email():
    e = new_email("forgot")
    register(e)
    r = requests.post(f"{API}/auth/forgot-password", json={"email": e}, timeout=30)
    print("forgot known:", r.status_code, r.text)
    assert r.status_code in (200, 503)


def test_reset_password_flow():
    e = new_email("reset")
    _, r = register(e)
    uid = r.json()["user_id"]
    tok = f"testtok_{uuid.uuid4().hex}"
    mongo(f"db.password_reset_tokens.insertOne({{token:'{tok}', user_id:'{uid}', used:false, expires_at:new Date(Date.now()+3600000)}})")
    x = requests.Session()
    rr = x.post(f"{API}/auth/reset-password", json={"token": tok, "password": "NewPass456!"}, timeout=15)
    assert rr.status_code == 200 and rr.json()["user_id"] == uid
    assert x.get(f"{API}/auth/me", timeout=15).status_code == 200
    again = requests.post(f"{API}/auth/reset-password", json={"token": tok, "password": "Other789!!"}, timeout=15)
    assert again.status_code == 400 and "expired or was already used" in again.json()["detail"]
    assert requests.post(f"{API}/auth/login", json={"email": e, "password": "NewPass456!"}, timeout=15).status_code == 200
    assert requests.post(f"{API}/auth/login", json={"email": e, "password": "GoodPass123!"}, timeout=15).status_code == 401


def test_reset_expired_token():
    e = new_email("rexp")
    _, r = register(e)
    uid = r.json()["user_id"]
    tok = f"testtok_{uuid.uuid4().hex}"
    mongo(f"db.password_reset_tokens.insertOne({{token:'{tok}', user_id:'{uid}', used:false, expires_at:new Date(Date.now()-60000)}})")
    rr = requests.post(f"{API}/auth/reset-password", json={"token": tok, "password": "NewPass456!"}, timeout=15)
    assert rr.status_code == 400


# --- per-account isolation ---
def test_bets_isolated_between_accounts():
    t = requests.Session()
    assert t.post(f"{API}/auth/login", json={"email": TEST_EMAIL, "password": TEST_PW}, timeout=15).status_code == 200
    tb = t.get(f"{API}/bets/all", timeout=30)
    assert tb.status_code == 200
    e = new_email("iso")
    x, _ = register(e)
    day = (datetime.now(ZoneInfo("America/New_York")) - timedelta(hours=6)).strftime("%y%b%d").upper()
    bet = {"player": "TEST_Player", "team": "TST", "game_code": f"{day}AAABBB", "game_label": "TEST", "combo": "TEST combo",
           "legs": [{"ticker": "T1", "market": "pts", "threshold": 10}, {"ticker": "T2", "market": "reb", "threshold": 5}],
           "price": 0.3, "books": {}, "stake": 5}
    cr = x.post(f"{API}/bets", json=bet, timeout=30)
    assert cr.status_code in (200, 201), cr.text
    bid = cr.json().get("id")
    tb2 = t.get(f"{API}/bets/all", timeout=30).json()
    ids_t = [b.get("id") for b in tb2] if isinstance(tb2, list) else []
    assert bid not in ids_t
    # other account can't delete it
    assert t.delete(f"{API}/bets/{bid}", timeout=15).status_code == 404
    xa = x.get(f"{API}/bets/all", timeout=30).json()
    assert isinstance(xa, list) and len(xa) == 1
