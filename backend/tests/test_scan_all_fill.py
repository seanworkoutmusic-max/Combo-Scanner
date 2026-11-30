# Scanner "scan all games" regression: board keeps DK-unpriced combos, sgp-fill re-prices them (light, rate-limit friendly)
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


@pytest.fixture(scope="module")
def slate():
    r = requests.get(f"{BASE_URL}/api/scanner/games", timeout=60)
    assert r.status_code == 200
    gs = [g for g in r.json() if g["kalshi"]]
    if not gs:
        pytest.skip("No Kalshi games on slate")
    return [g for g in gs if g["date"] == gs[0]["date"]]


# Board: single game, reb/ast filter, payload shape incl. sgp dict (may be empty while pending)
def test_board_single_game_shape(slate):
    code = slate[0]["code"]
    r = requests.get(f"{BASE_URL}/api/scanner/board", params={"ra": 6, "game": code}, timeout=70)
    assert r.status_code == 200
    d = r.json()
    assert d["games"] == 1
    assert "sgp_pending" in d["books"]
    for p in d["players"]:
        assert p["game"]["code"] == code
        assert isinstance(p["sgp"], dict)
        assert set(p["sgp"]) <= {"dk"}  # DraftKings only
        assert p["combos"][0]["live"]["yes_price"]


# sgp-fill: empty items returns empty list quickly
def test_sgp_fill_empty():
    r = requests.post(f"{BASE_URL}/api/scanner/sgp-fill", json={"items": []}, timeout=30)
    assert r.status_code == 200
    assert r.json()["sgp"] == []


# sgp-fill: bad payload -> 422 validation
def test_sgp_fill_validation():
    r = requests.post(f"{BASE_URL}/api/scanner/sgp-fill", json={"items": [{"code": "X"}]}, timeout=30)
    assert r.status_code == 422


# Board: invalid game code rejected
def test_board_bad_game_code():
    r = requests.get(f"{BASE_URL}/api/scanner/board", params={"game": "bad"}, timeout=30)
    assert r.status_code == 422
