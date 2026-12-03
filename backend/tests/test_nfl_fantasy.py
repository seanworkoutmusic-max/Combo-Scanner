import asyncio
import math

import pytest

import nfl_fantasy as nf


def test_devig_and_poisson_mean():
    assert nf.devig(-110, -110) == pytest.approx(0.5)
    lam = nf.poisson_mean(4.5, 0.5)
    assert nf._poisson_over(lam, 4.5) == pytest.approx(0.5, abs=1e-6)
    assert 4.4 < lam < 5.0


def test_anytime_td_mean():
    assert nf.stat_mean("anytime", "tds", 0.5, 0.4) == pytest.approx(-math.log(0.6))


def test_yards_mean_moves_with_price():
    even = nf.stat_mean("lognormal", "rec_yds", 60.5, 0.5)
    juiced = nf.stat_mean("lognormal", "rec_yds", 60.5, 0.6)
    assert even > 60.5 and juiced > even
    assert nf.stat_mean("normal", "pass_yds", 250.5, 0.5) == pytest.approx(250.5)


def _outs(name, point, over, under):
    return [{"name": "Over", "description": name, "point": point, "price": over},
            {"name": "Under", "description": name, "point": point, "price": under}]


ODDS = {"bookmakers": [{"key": "draftkings", "markets": [
    {"key": "player_receptions", "outcomes": _outs("Amon-Ra St. Brown", 6.5, -120, 100)},
    {"key": "player_reception_yds", "outcomes": _outs("Amon-Ra St. Brown", 75.5, -110, -110)},
    {"key": "player_anytime_td", "outcomes": [{"name": "Yes", "description": "Amon-Ra St. Brown", "price": 110}]},
    {"key": "player_pass_yds", "outcomes": _outs("Jared Goff", 255.5, -110, -110)},
    {"key": "player_pass_tds", "outcomes": _outs("Jared Goff", 1.5, -150, 120)},
]}]}

PP = {"data": [
    {"type": "projection", "attributes": {"stat_type": "Fantasy Score", "odds_type": "standard", "line_score": 15.5, "description": "GB"},
     "relationships": {"new_player": {"data": {"id": "1"}}}},
    {"type": "projection", "attributes": {"stat_type": "Fantasy Score", "odds_type": "goblin", "line_score": 12.5, "description": "GB"},
     "relationships": {"new_player": {"data": {"id": "1"}}}},
    {"type": "projection", "attributes": {"stat_type": "Fantasy Score", "odds_type": "standard", "line_score": 17.5, "description": "GB"},
     "relationships": {"new_player": {"data": {"id": "2"}}}},
    {"type": "projection", "attributes": {"stat_type": "Pass Yards", "odds_type": "standard", "line_score": 250.5, "description": "GB"},
     "relationships": {"new_player": {"data": {"id": "2"}}}},
], "included": [
    {"type": "new_player", "id": "1", "attributes": {"display_name": "Amon-Ra St. Brown", "team": "DET", "position": "WR"}},
    {"type": "new_player", "id": "2", "attributes": {"display_name": "Jared Goff", "team": "DET", "position": "QB"}},
]}


class _Resp:
    def __init__(self, data):
        self.data, self.headers, self.status_code = data, {"x-requests-remaining": "480"}, 200

    def raise_for_status(self):
        pass

    def json(self):
        return self.data


class _Client:
    def __init__(self, *a, **k):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        pass

    async def get(self, url, params=None):
        if "prizepicks" in url:
            return _Resp(PP)
        if url.endswith("/events"):
            return _Resp([{"id": "ev1", "commence_time": "2026-12-06T18:00:00Z", "away_team": "Green Bay Packers", "home_team": "Detroit Lions"}])
        return _Resp(ODDS)


def test_board_end_to_end(monkeypatch):
    monkeypatch.setenv("ODDS_API_KEY", "x")
    monkeypatch.setattr(nf.httpx, "AsyncClient", _Client)
    nf._pp.update(t=0, rows=[]); nf._events.update(t=0, data=[]); nf._odds.clear()
    d = asyncio.run(nf.board())
    rows = {r["player"]: r for r in d["rows"]}
    assert set(rows) == {"Amon-Ra St. Brown", "Jared Goff"}  # goblin + non-fantasy lines dropped
    wr = rows["Amon-Ra St. Brown"]
    assert wr["line"] == 15.5 and wr["game"]["home"] == "DET"
    assert 18 < wr["projection"] < 24 and wr["pick"] == "More"
    qb = rows["Jared Goff"]
    assert "INT" in qb["missing"] and qb["projection"] > 15
    g = asyncio.run(nf.games())
    assert g["games"][0]["lines"] == 2
