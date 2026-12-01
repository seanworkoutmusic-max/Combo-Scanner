# Kalshi combo tool: NFL + game lines (moneyline/spread/total) in the Parlay Builder APIs
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
NFL_GAME = "26DEC03KCLAR"
NBA_GAME = "26NOV30BOSDAL"
ML = f"KXNFLGAME-{NFL_GAME}-KC"
TOT = f"KXNFLTOTAL-{NFL_GAME}-45"
KW_RUSH = f"KXNFLRSHYDS-{NFL_GAME}-LARKWILLIAMS23-20"


@pytest.fixture(scope="module")
def s():
    x = requests.Session()
    x.headers.update({"Content-Type": "application/json"})
    return x


@pytest.fixture(scope="module")
def nfl_game(s):
    r = s.get(f"{BASE_URL}/api/props/game/{NFL_GAME}", timeout=60)
    if r.status_code == 404:
        pytest.skip("KC@LAR no longer open on Kalshi")
    assert r.status_code == 200
    return r.json()


# Games list per sport
class TestGames:
    def test_nfl_games(self, s):
        r = s.get(f"{BASE_URL}/api/props/games", params={"sport": "nfl"}, timeout=60)
        assert r.status_code == 200
        g = r.json()
        assert len(g) > 0 and all(x["sport"] == "nfl" for x in g)
        assert any(x["code"] == NFL_GAME and x["teams"] == ["KC", "LAR"] for x in g)
        assert [x["date"] for x in g] == sorted(x["date"] for x in g)

    def test_nba_games(self, s):
        g = s.get(f"{BASE_URL}/api/props/games", params={"sport": "nba"}, timeout=60).json()
        assert len(g) > 0 and all(x["sport"] == "nba" for x in g)

    def test_default_sport_is_nba(self, s):
        g = s.get(f"{BASE_URL}/api/props/games", timeout=60).json()
        assert all(x["sport"] == "nba" for x in g)

    def test_unknown_sport_404(self, s):
        assert s.get(f"{BASE_URL}/api/props/games", params={"sport": "mlb"}, timeout=30).status_code == 404

    def test_nfl_players(self, s):
        p = s.get(f"{BASE_URL}/api/props/players", params={"sport": "nfl"}, timeout=60).json()
        kw = [x for x in p if x["name"] == "Kyren Williams"]
        assert kw and kw[0]["game"].endswith("KCLAR") or any(x["game"] == NFL_GAME for x in kw)


# Single-game payload with the 'Game lines' entry first
class TestGame:
    def test_nfl_game_lines_first(self, nfl_game):
        p0 = nfl_game["players"][0]
        assert nfl_game["game"]["sport"] == "nfl"
        assert p0["key"] == "game" and p0["is_game"] is True
        labels = [m["label"] for m in p0["markets"]]
        assert labels == [l for l in ["Moneyline", "Spread", "Game Total"] if l in labels] and "Moneyline" in labels
        ml = next(m for m in p0["markets"] if m["label"] == "Moneyline")["lines"]
        assert {l["team"] for l in ml} == {"KC", "LAR"}
        sp = next(m for m in p0["markets"] if m["label"] == "Spread")["lines"]
        kc4 = next(l for l in sp if l["ticker"].endswith("-KC4"))
        assert kc4["ob_key"] == "KC|3.5" and kc4["line"] == 3.5
        tot = next(m for m in p0["markets"] if m["label"] == "Game Total")["lines"]
        t45 = next(l for l in tot if l["ticker"] == TOT)
        assert t45["ob_key"] == 44.5 and t45["team"] is None

    def test_nfl_players_present(self, nfl_game):
        kw = next(p for p in nfl_game["players"] if p["name"] == "Kyren Williams")
        assert kw["team"] == "LAR"
        assert "Rushing Yards" in [m["label"] for m in kw["markets"]]

    def test_nba_game_has_game_lines(self, s):
        r = s.get(f"{BASE_URL}/api/props/game/{NBA_GAME}", timeout=60)
        if r.status_code == 404:
            pytest.skip("NBA game closed")
        d = r.json()
        assert d["players"][0]["key"] == "game" and d["players"][0]["is_game"]
        assert len(d["players"]) > 1 and d["players"][1]["markets"]

    def test_unknown_game_404(self, s):
        assert s.get(f"{BASE_URL}/api/props/game/26JAN01AAABBB", timeout=30).status_code == 404


# Slip + SGP (OddsBlaze, priority lane; keep calls few)
class TestSlipSgp:
    def test_slip_game_lines(self, s, nfl_game):
        r = s.post(f"{BASE_URL}/api/props/slip", json={"tickers": [ML, TOT]}, timeout=60)
        assert r.status_code == 200
        legs = r.json()["legs"]
        assert legs[0]["ticker"] == ML and legs[0]["market"] == "Moneyline"
        assert legs[1]["market"] == "Game Total" and legs[1]["line"] == 44.5

    def test_sgp_ml_total(self, s, nfl_game):
        d = s.post(f"{BASE_URL}/api/props/sgp", json={"tickers": [ML, TOT]}, timeout=90).json()
        assert d["configured"] is True
        assert isinstance(d["prices"], dict) and len(d["prices"]) >= 1, d
        assert len(d["legs"]) == 2
        for l in d["legs"]:
            assert l["books"] and l["fair_by_book"] and 0 < l["fair"] < 1

    def test_sgp_prop_plus_ml(self, s, nfl_game):
        d = s.post(f"{BASE_URL}/api/props/sgp", json={"tickers": [KW_RUSH, ML]}, timeout=90).json()
        assert len(d["legs"]) == 2
        print("prop+ml", d["prices"], d["legs"][0])
        assert d["legs"][1]["fair"] is not None

    def test_sgp_cross_game_empty(self, s):
        d = s.post(f"{BASE_URL}/api/props/sgp", json={"tickers": [ML, "KXNFLGAME-26NOV30CARTB-TB"]}, timeout=60).json()
        assert d["prices"] == {} and d["legs"] == []

    def test_sgp_unknown_ticker_empty(self, s):
        d = s.post(f"{BASE_URL}/api/props/sgp", json={"tickers": [ML, "KXFAKE-1-2"]}, timeout=60).json()
        assert d["prices"] == {} and d["legs"] == []


# Kalshi RFQ live quote on NFL legs (server key)
class TestQuote:
    def test_quote_nfl(self, s, nfl_game):
        r = s.post(f"{BASE_URL}/api/props/kalshi-quote", json={"tickers": [ML, TOT], "target_dollars": 10}, timeout=120)
        print("quote", r.status_code, r.text[:300])
        assert r.status_code == 200
        d = r.json()
        assert "yes_price" in d

    def test_quote_one_leg_400(self, s):
        r = s.post(f"{BASE_URL}/api/props/kalshi-quote", json={"tickers": [ML]}, timeout=30)
        assert r.status_code == 400
