# Bet Tracker API: create with combo_ticker (Bet-button payload), persistence, delete
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
PAYLOAD = {
    "player": "TEST_Player", "team": "DEN", "game_code": "", "game_label": "DEN @ IND",
    "combo": "6+ Rebounds & 6+ Assists",
    "legs": [{"ticker": "KXNBAREB-TEST-6", "market": "Rebounds", "threshold": 6},
             {"ticker": "KXNBAAST-TEST-6", "market": "Assists", "threshold": 6, "extra": "ignored"}],
    "price": 0.05, "books": {"dk_sgp": 1500}, "ev": 0.1, "stake": 10,
    "combo_ticker": "KXMVECROSSCATEGORY-TEST-ABC",
}


@pytest.fixture(scope="module")
def created():
    ids = []
    yield ids
    for i in ids:
        requests.delete(f"{BASE_URL}/api/bets/{i}")


def _today_code():
    bets = requests.get(f"{BASE_URL}/api/bets").json()
    return bets[0]["game_code"] if bets else "26JAN01DENIND"


class TestBetTracking:
    def test_create_persists_combo_ticker(self, created):
        body = {**PAYLOAD, "game_code": _today_code()}
        r = requests.post(f"{BASE_URL}/api/bets", json=body)
        assert r.status_code == 200, r.text
        d = r.json()
        created.append(d["id"])
        assert d["combo_ticker"] == PAYLOAD["combo_ticker"]
        assert d["legs"][1] == {"ticker": "KXNBAAST-TEST-6", "market": "Assists", "threshold": 6.0}
        allb = requests.get(f"{BASE_URL}/api/bets/all").json()
        got = next(b for b in allb if b["id"] == d["id"])
        assert got["combo_ticker"] == PAYLOAD["combo_ticker"] and got["status"] == "pending"

    def test_combo_ticker_optional(self, created):
        body = {**PAYLOAD, "game_code": _today_code()}
        body.pop("combo_ticker")
        r = requests.post(f"{BASE_URL}/api/bets", json=body)
        assert r.status_code == 200
        created.append(r.json()["id"])
        assert r.json()["combo_ticker"] is None

    def test_invalid_price_rejected(self):
        r = requests.post(f"{BASE_URL}/api/bets", json={**PAYLOAD, "game_code": "X", "price": 1.5})
        assert r.status_code == 422

    def test_delete_and_404(self):
        r = requests.post(f"{BASE_URL}/api/bets", json={**PAYLOAD, "game_code": _today_code()})
        bid = r.json()["id"]
        assert requests.delete(f"{BASE_URL}/api/bets/{bid}").status_code in (200, 204)
        assert requests.delete(f"{BASE_URL}/api/bets/{bid}").status_code == 404
        assert all(b["id"] != bid for b in requests.get(f"{BASE_URL}/api/bets/all").json())
