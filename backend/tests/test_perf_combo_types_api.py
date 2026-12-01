# Performance page: GET /api/kalshi/portfolio combo 'type' grouping (read-only)
import os
import sys
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    for line in open("/app/frontend/.env"):
        if line.startswith("REACT_APP_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
TOKEN = "tmp_perf_test"
sys.path.insert(0, "/app/backend")


@pytest.fixture(scope="module")
def portfolio():
    r = requests.get(f"{BASE_URL}/api/kalshi/portfolio", headers={"Authorization": f"Bearer {TOKEN}"}, timeout=120)
    if r.status_code in (401, 403):
        pytest.skip("owner session tmp_perf_test not valid")
    assert r.status_code == 200, r.text[:300]
    return r.json()


def test_unauth_rejected():
    r = requests.get(f"{BASE_URL}/api/kalshi/portfolio", timeout=30)
    assert r.status_code in (401, 403)


def test_shape(portfolio):
    assert {"balance", "portfolio_value", "summary", "bets"} <= portfolio.keys()
    assert len(portfolio["bets"]) == portfolio["summary"]["trades"]


def test_every_bet_has_type(portfolio):
    for b in portfolio["bets"]:
        assert isinstance(b.get("type"), str) and b["type"]


def test_expected_types_present(portfolio):
    types = {b["type"] for b in portfolio["bets"]}
    for t in ["6+ REB / 6+ AST", "8+ REB / 8+ AST", "10+ PTS / 6+ REB"]:
        assert t in types
    assert len(types) >= 10


def test_type_totals_match_summary(portfolio):
    done = [b for b in portfolio["bets"] if b["status"] != "open"]
    groups = {}
    for b in done:
        g = groups.setdefault(b["type"], [0, 0.0])
        g[0] += 1
        g[1] += b["pnl"]
    assert sum(g[0] for g in groups.values()) == len(done)
    assert abs(sum(g[1] for g in groups.values()) - portfolio["summary"]["pnl"]) < 0.05


def test_type_matches_legs(portfolio):
    from kalshi_auth import combo_type
    for b in portfolio["bets"]:
        assert combo_type(b["legs"]) == b["type"]


def test_combo_type_unit():
    from kalshi_auth import combo_type
    assert combo_type(["Amen Thompson 6+ AST", "Amen Thompson 6+ REB"]) == "6+ REB / 6+ AST"
    assert combo_type(["X 6+ REB", "X 10+ PTS"]) == "10+ PTS / 6+ REB"
    assert combo_type([]) == "Unknown"
