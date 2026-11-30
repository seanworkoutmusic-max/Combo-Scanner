# PrizePicks Optimizer performance tracker: /api/prizepicks/tracker, auto-tracking (locked first sighting), grading
import os
import sys
import asyncio
import pytest
import requests
import pymongo
from motor.motor_asyncio import AsyncIOMotorClient

sys.path.insert(0, "/app/backend")

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "test_database"
STATS = ["fieldGoalsAttempted", "threePointersAttempted", "twoPointersAttempted", "fieldGoalsMade"]


@pytest.fixture(scope="module")
def mdb():
    return pymongo.MongoClient(MONGO_URL)[DB_NAME]


# Tracker endpoint shape
class TestTrackerEndpoint:
    def test_shape(self):
        r = requests.get(f"{BASE_URL}/api/prizepicks/tracker", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["min_edge"] == 0.1
        for k in ["won", "lost", "push", "void", "pending", "hit_rate", "avg_edge"]:
            assert k in d["summary"]
        assert set(d["by_stat"].keys()) == set(STATS)
        assert set(d["by_side"].keys()) == {"Over", "Under"}
        assert isinstance(d["picks"], list)
        for p in d["picks"]:
            assert p["edge"] >= 0.10
            assert p["status"] in ("pending", "won", "lost", "push", "void")
            assert "_id" not in p
        s = d["summary"]
        assert s["won"] + s["lost"] + s["push"] + s["void"] + s["pending"] == len(d["picks"])

    def test_stat_filter(self):
        r = requests.get(f"{BASE_URL}/api/prizepicks/tracker", params={"stat": "threePointersAttempted"}, timeout=30)
        assert r.status_code == 200
        assert all(p["stat"] == "threePointersAttempted" for p in r.json()["picks"])


# Board routes still work and auto-track without changing locked picks
class TestBoardAndLocking:
    def test_boards(self, mdb):
        before = {d["key"]: d for d in mdb.pp_tracked.find({}, {"_id": 0})}
        for s in ["fga", "threePointersAttempted"]:
            r = requests.get(f"{BASE_URL}/api/prizepicks/{s}", timeout=90)
            assert r.status_code == 200, r.text
            d = r.json()
            assert d["configured"] is True
            assert isinstance(d["rows"], list)
        requests.get(f"{BASE_URL}/api/prizepicks/fga", timeout=90)
        import time; time.sleep(3)
        after = list(mdb.pp_tracked.find({}, {"_id": 0}))
        keys = [d["key"] for d in after]
        assert len(keys) == len(set(keys)), "duplicate tracked keys"
        for d in after:
            if d["key"] in before:
                b = before[d["key"]]
                for f in ("line", "edge", "p", "tracked_at", "side"):
                    assert d[f] == b[f], f"{d['key']} {f} changed"

    def test_unknown_stat_404(self):
        assert requests.get(f"{BASE_URL}/api/prizepicks/bogus", timeout=30).status_code == 404


# Grading via ESPN box score with a temporary TEST doc
class TestGrading:
    def test_grade_test_doc(self, mdb):
        import pp_tracker
        key = "TEST|bobby-portis-fga"
        doc = {"key": key, "stat": "fieldGoalsAttempted", "label": "fga", "player": "Bobby Portis", "team": "MIA",
               "game": "MIA @ CLE", "starts_at": "2026-11-29T23:00:00.000Z", "line": 4.5, "side": "Over", "p": 0.66,
               "edge": 0.12, "source": "model", "status": "pending", "actual": None, "tracked_at": "2026-11-29T20:00:00+00:00"}
        mdb.pp_tracked.delete_many({"key": key})
        mdb.pp_tracked.insert_one(dict(doc))
        try:
            async def run():
                c = AsyncIOMotorClient(MONGO_URL)
                await pp_tracker.grade(c[DB_NAME])
            asyncio.run(run())
            g = mdb.pp_tracked.find_one({"key": key}, {"_id": 0})
            print("GRADED", g)
            assert g["status"] in ("won", "lost", "push", "void")
            if g["status"] != "void":
                assert isinstance(g["actual"], int)
                exp = "push" if g["actual"] == 4.5 else ("won" if g["actual"] > 4.5 else "lost")
                assert g["status"] == exp
            # appears in summary
            d = requests.get(f"{BASE_URL}/api/prizepicks/tracker", timeout=30).json()
            assert any(p["key"] == key for p in d["picks"])
        finally:
            mdb.pp_tracked.delete_one({"key": key})
        assert mdb.pp_tracked.find_one({"key": key}) is None
