# Anonymous browsing: public data routes open, bets + Kalshi account/trading routes require sign-in
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
TEST_EMAIL = "test.user@example.com"
TEST_PW = "TestPass123!"


@pytest.fixture
def anon():
    return requests.Session()


# Public routes (no auth)
@pytest.mark.parametrize("path", ["/api/status", "/api/scanner/games", "/api/live-tracker", "/api/injuries", "/api/outliers", "/api/games"])
def test_public_get_routes_open(anon, path):
    r = anon.get(f"{BASE_URL}{path}", timeout=90)
    assert r.status_code not in (401, 403), f"{path} -> {r.status_code}"
    assert r.status_code < 500, f"{path} -> {r.status_code} {r.text[:200]}"


def test_scanner_board_open(anon):
    games = anon.get(f"{BASE_URL}/api/scanner/games", timeout=60).json()
    assert isinstance(games, list)
    params = {"game": games[0]["code"]} if games else {}
    r = anon.get(f"{BASE_URL}/api/scanner/board", params=params, timeout=90)
    assert r.status_code == 200, r.text[:200]
    assert isinstance(r.json(), dict)


# Protected routes (must be 401 anon)
@pytest.mark.parametrize("method,path,body", [
    ("GET", "/api/bets", None),
    ("GET", "/api/bets/all", None),
    ("POST", "/api/bets/grade", None),
    ("POST", "/api/bets", {"game_code": "X", "player": "TEST_p", "combo": "x", "legs": []}),
    ("PATCH", "/api/bets/abc", {"status": "won"}),
    ("DELETE", "/api/bets/abc", None),
    ("GET", "/api/kalshi/account", None),
    ("POST", "/api/kalshi/link", {"key_id": "x", "private_key": "y"}),
    ("DELETE", "/api/kalshi/link", None),
    ("POST", "/api/kalshi/bet", {"tickers": ["a", "b"], "dollars": 1}),
    ("GET", "/api/auth/me", None),
])
def test_protected_routes_401(anon, method, path, body):
    r = anon.request(method, f"{BASE_URL}{path}", json=body, timeout=30)
    assert r.status_code == 401, f"{method} {path} -> {r.status_code} {r.text[:200]}"


def test_signed_in_bets_still_work():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": TEST_EMAIL, "password": TEST_PW}, timeout=30)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code}")
    b = s.get(f"{BASE_URL}/api/bets", timeout=30)
    assert b.status_code == 200 and isinstance(b.json(), list)
    a = s.get(f"{BASE_URL}/api/kalshi/account", timeout=30)
    assert a.status_code == 200
