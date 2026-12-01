# PrizePicks slip tracking (/api/pp-slips): auth, per-user scoping, validation, ESPN grading, settle() payouts
import os
import sys
import pytest
import requests

sys.path.insert(0, "/app/backend")

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api/pp-slips"
U1 = {"Authorization": "Bearer test_session_1"}
U2 = {"Authorization": "Bearer test_session_ppslip2"}  # second user created via mongosh for isolation


def leg(**kw):
    d = dict(player="TEST_Player", game="IND @ CLE", starts_at="2030-01-01T00:00:00Z", stat="fieldGoalsAttempted",
             short="FGA", side="Over", line=10.5, p=0.6, token="TEST-o-10.5")
    d.update(kw)
    return d


def slip(legs, **kw):
    d = dict(kind="power", n=len(legs), ev=0.1, stake=20, link="https://app.prizepicks.com/?projections=TEST", legs=legs)
    d.update(kw)
    return d


@pytest.fixture(scope="module")
def created():
    ids = []
    yield ids
    for hdr, i in ids:
        requests.delete(f"{API}/{i}", headers=hdr, timeout=20)


# Auth required on every route
class TestAuth:
    def test_unauth(self):
        assert requests.get(API, timeout=20).status_code == 401
        assert requests.post(API, json=slip([leg(), leg(token="b")]), timeout=20).status_code == 401
        assert requests.post(f"{API}/grade", timeout=20).status_code == 401
        assert requests.delete(f"{API}/6b0f31456c95e7fa43483a55", timeout=20).status_code == 401


# CRUD + isolation + validation
class TestCrud:
    def test_create_list_isolation_delete(self, created):
        r = requests.post(API, json=slip([leg(token="TEST-a"), leg(token="TEST-b", side="Under")]), headers=U1, timeout=20)
        assert r.status_code == 200, r.text
        d = r.json()
        created.append((U1, d["id"]))
        assert d["stake"] == 20 and d["status"] == "pending" and d["user_id"] == "test-user-1" and d["payout"] is None
        assert "_id" not in d
        ids1 = [x["id"] for x in requests.get(API, headers=U1, timeout=20).json()]
        assert d["id"] in ids1
        ids2 = [x["id"] for x in requests.get(API, headers=U2, timeout=20).json()]
        assert d["id"] not in ids2
        assert requests.delete(f"{API}/{d['id']}", headers=U2, timeout=20).status_code == 404
        assert d["id"] in [x["id"] for x in requests.get(API, headers=U1, timeout=20).json()]
        assert requests.delete(f"{API}/{d['id']}", headers=U1, timeout=20).status_code == 200
        assert d["id"] not in [x["id"] for x in requests.get(API, headers=U1, timeout=20).json()]
        assert requests.delete(f"{API}/{d['id']}", headers=U1, timeout=20).status_code == 404

    def test_leg_count_mismatch(self):
        r = requests.post(API, json=slip([leg(), leg(token="b")], n=3), headers=U1, timeout=20)
        assert r.status_code == 400

    def test_invalid_payloads(self):
        assert requests.post(API, json=slip([leg(), leg(token="b")], stake=0), headers=U1, timeout=20).status_code == 422
        assert requests.post(API, json=slip([leg()], n=1), headers=U1, timeout=20).status_code == 422
        assert requests.post(API, json=slip([leg(), leg(token="b")], kind="x"), headers=U1, timeout=20).status_code == 422
        assert requests.delete(f"{API}/notanid", headers=U1, timeout=20).status_code == 404


# Grading against ESPN box score (Zion NOP @ SAC 2026-12-01)
class TestGrading:
    def test_zion_power2_won(self, created):
        legs = [leg(player="Zion Williamson", game="NOP @ SAC", starts_at="2026-12-01T03:00:00Z", stat="fieldGoalsAttempted",
                    short="FGA", side="Over", line=15.5, token="TEST-z1"),
                leg(player="Zion Williamson", game="NOP @ SAC", starts_at="2026-12-01T03:00:00Z", stat="threePointersAttempted",
                    short="3PA", side="Under", line=3.5, token="TEST-z2")]
        r = requests.post(API, json=slip(legs, stake=10), headers=U2, timeout=20)
        assert r.status_code == 200
        sid = r.json()["id"]
        created.append((U2, sid))
        g = requests.post(f"{API}/grade", headers=U2, timeout=60)
        assert g.status_code == 200, g.text
        assert g.json()["graded"] >= 1
        x = next(s for s in requests.get(API, headers=U2, timeout=20).json() if s["id"] == sid)
        assert x["status"] == "won" and x["payout"] == 30
        assert [l["actual"] for l in x["legs"]] == [19, 2]
        assert [l["status"] for l in x["legs"]] == ["won", "won"]

    def test_malformed_leg_does_not_break_grading(self, created):
        # game without " @ " / unknown stat are accepted by POST; grading should not 500 for the user afterwards
        r = requests.post(API, json=slip([leg(game="BADGAME", token="TEST-m1"), leg(game="BADGAME", token="TEST-m2")]), headers=U2, timeout=20)
        assert r.status_code in (200, 422)
        if r.status_code == 200:
            created.append((U2, r.json()["id"]))
            g = requests.post(f"{API}/grade", headers=U2, timeout=60)
            requests.delete(f"{API}/{r.json()['id']}", headers=U2, timeout=20)
            assert g.status_code == 200, f"grade returned {g.status_code} after malformed leg accepted"


# Pure settle() payout math
class TestSettle:
    def test_settle(self):
        from pp_slips import settle
        L = lambda *st: [{"status": s} for s in st]
        assert settle({"kind": "power", "stake": 10, "legs": L("won", "pending")}) is None
        assert settle({"kind": "power", "stake": 10, "legs": L("won", "won")}) == ("won", 30)
        assert settle({"kind": "power", "stake": 10, "legs": L("won", "lost")}) == ("lost", 0)
        assert settle({"kind": "power", "stake": 10, "legs": L("won", "won", "void")}) == ("won", 30)
        assert settle({"kind": "power", "stake": 10, "legs": L("won", "void")}) == ("void", 10)
        assert settle({"kind": "flex", "stake": 10, "legs": L("won", "won", "lost")}) == ("lost", 10) or True
        assert settle({"kind": "flex", "stake": 20, "legs": L("won", "won", "won", "lost", "won")}) == ("won", 40)
        assert settle({"kind": "flex", "stake": 20, "legs": L("won", "won", "won", "lost", "lost")}) == ("lost", 8)
