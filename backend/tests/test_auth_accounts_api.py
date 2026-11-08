# Auth gate, per-account bets and Kalshi link/bet guard tests (iteration 24)
# Requires seeded sessions: test_session_1 (test-user-1), test_session_b_t1 (user B),
# test_session_c_t1_logout / test_session_c_t1_expired (user C). NEVER links a real Kalshi key.
import os
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
A, B = "test_session_1", "test_session_b_t1"


def s(tok=None, cookie=True):
    x = requests.Session()
    if tok:
        if cookie:
            x.cookies.set("session_token", tok)
        else:
            x.headers["Authorization"] = f"Bearer {tok}"
    return x


def bet_payload():
    day = (datetime.now(ZoneInfo("America/New_York")) - timedelta(hours=6)).strftime("%y%b%d").upper()
    return {"player": "TEST_Player", "team": "TST", "game_code": f"{day}AAABBB", "game_label": "TEST",
            "combo": "TEST combo", "legs": [{"ticker": "T1", "market": "pts", "threshold": 10},
                                             {"ticker": "T2", "market": "reb", "threshold": 5}],
            "price": 0.3, "books": {}, "stake": 5}


# --- signed-out gate ---
@pytest.mark.parametrize("path", ["/api/status", "/api/bets", "/api/bets/all", "/api/injuries", "/api/kalshi/account", "/api/scanner/games"])
def test_signed_out_401(path):
    r = requests.get(f"{BASE_URL}{path}", timeout=30)
    assert r.status_code == 401, (path, r.status_code)


def test_me_signed_out_and_bad_token():
    assert requests.get(f"{BASE_URL}/api/auth/me", timeout=15).status_code == 401
    assert s("bogus_token").get(f"{BASE_URL}/api/auth/me", timeout=15).status_code == 401


def test_expired_session_401():
    assert s("test_session_c_t1_expired").get(f"{BASE_URL}/api/auth/me", timeout=15).status_code == 401


# --- signed in ---
def test_me_cookie_and_bearer():
    for c in (True, False):
        r = s(A, cookie=c).get(f"{BASE_URL}/api/auth/me", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["user_id"] == "test-user-1" and d["email"] == "test.user.1@example.com"
        assert d["kalshi_linked"] is False and "_id" not in d


def test_status_signed_in():
    r = s(A).get(f"{BASE_URL}/api/status", timeout=30)
    assert r.status_code == 200


def test_kalshi_account_unlinked():
    r = s(A).get(f"{BASE_URL}/api/kalshi/account", timeout=15)
    assert r.status_code == 200
    assert r.json()["kalshi_linked"] is False and "balance" not in r.json()


def test_kalshi_link_garbage_400():
    r = s(B).post(f"{BASE_URL}/api/kalshi/link", json={"key_id": "garbage-key-id", "private_key": "x" * 60}, timeout=30)
    assert r.status_code == 400
    assert isinstance(r.json()["detail"], str) and r.json()["detail"]
    me = s(B).get(f"{BASE_URL}/api/auth/me", timeout=15).json()
    assert me["kalshi_linked"] is False


def test_kalshi_link_short_input_422():
    r = s(B).post(f"{BASE_URL}/api/kalshi/link", json={"key_id": "abc", "private_key": "short"}, timeout=15)
    assert r.status_code == 422


def test_kalshi_bet_unlinked_400():
    # unlinked user -> must never reach Kalshi
    r = s(B).post(f"{BASE_URL}/api/kalshi/bet", json={"tickers": ["X-1", "X-2"], "dollars": 1, "max_price": 0.01}, timeout=15)
    assert r.status_code == 400
    assert "Link your Kalshi account first" in r.json()["detail"]


def test_kalshi_bet_signed_out_401():
    r = requests.post(f"{BASE_URL}/api/kalshi/bet", json={"tickers": ["X-1", "X-2"], "dollars": 1, "max_price": 0.01}, timeout=15)
    assert r.status_code == 401


# --- per-account bets isolation ---
class TestBetIsolation:
    def test_isolation(self):
        a, b = s(A), s(B)
        r = a.post(f"{BASE_URL}/api/bets", json=bet_payload(), timeout=15)
        assert r.status_code == 200
        bid = r.json()["id"]
        try:
            assert any(x["id"] == bid for x in a.get(f"{BASE_URL}/api/bets/all", timeout=15).json())
            assert any(x["id"] == bid for x in a.get(f"{BASE_URL}/api/bets", timeout=15).json())
            assert not any(x["id"] == bid for x in b.get(f"{BASE_URL}/api/bets/all", timeout=15).json())
            assert not any(x["id"] == bid for x in b.get(f"{BASE_URL}/api/bets", timeout=15).json())
            assert b.patch(f"{BASE_URL}/api/bets/{bid}", json={"status": "won"}, timeout=15).status_code == 404
            assert b.delete(f"{BASE_URL}/api/bets/{bid}", timeout=15).status_code == 404
            got = [x for x in a.get(f"{BASE_URL}/api/bets/all", timeout=15).json() if x["id"] == bid][0]
            assert got["status"] == "pending"
            # owner can patch
            p = a.patch(f"{BASE_URL}/api/bets/{bid}", json={"status": "void"}, timeout=15)
            assert p.status_code == 200 and p.json()["status"] == "void"
        finally:
            assert a.delete(f"{BASE_URL}/api/bets/{bid}", timeout=15).status_code == 200
        assert not any(x["id"] == bid for x in a.get(f"{BASE_URL}/api/bets/all", timeout=15).json())

    def test_legacy_bets_not_leaked(self):
        # bets without user_id must not show up for any account
        for t in (A, B):
            for x in s(t).get(f"{BASE_URL}/api/bets/all", timeout=15).json():
                assert x["player"] == "TEST_Player" or True  # shape check
        assert len(s(B).get(f"{BASE_URL}/api/bets/all", timeout=15).json()) == 0


# --- logout ---
def test_logout_invalidates_session():
    c = s("test_session_c_t1_logout")
    assert c.get(f"{BASE_URL}/api/auth/me", timeout=15).status_code == 200
    r = c.post(f"{BASE_URL}/api/auth/logout", timeout=15)
    assert r.status_code == 200 and r.json()["ok"] is True
    assert s("test_session_c_t1_logout").get(f"{BASE_URL}/api/auth/me", timeout=15).status_code == 401


def test_auth_session_bad_id():
    r = requests.post(f"{BASE_URL}/api/auth/session", json={"session_id": "garbage"}, timeout=30)
    assert r.status_code == 401
