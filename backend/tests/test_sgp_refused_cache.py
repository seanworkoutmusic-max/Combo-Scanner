# Iter 28: DraftKings 404/422 refused combos are cached ~10 min, so a repeat sgp-fill returns fast without re-requesting
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


def test_refused_combos_cached():
    gs = [g for g in requests.get(f"{BASE_URL}/api/scanner/games", timeout=60).json() if g["kalshi"]]
    if not gs:
        pytest.skip("No Kalshi games")
    items = []
    for g in gs[:3]:
        d = requests.get(f"{BASE_URL}/api/scanner/board", params={"ra": 6, "game": g["code"]}, timeout=90).json()
        items += [{"code": p["game"]["code"], "player": p["key"],
                   "legs": [{"market": l["market"], "threshold": l["threshold"]} for l in p["combos"][0]["legs"]]}
                  for p in d["players"] if not p["sgp"]]
    if not items:
        pytest.skip("Every combo priced; nothing refused to check")
    r1 = requests.post(f"{BASE_URL}/api/scanner/sgp-fill", json={"items": items}, timeout=120)
    assert r1.status_code == 200
    unpriced = [it for it, s in zip(items, r1.json()["sgp"]) if not s]
    if not unpriced:
        pytest.skip("All filled on first round")
    t = time.time()
    r2 = requests.post(f"{BASE_URL}/api/scanner/sgp-fill", json={"items": unpriced}, timeout=120)
    dt = time.time() - t
    assert r2.status_code == 200
    print(f"{len(unpriced)} unpriced re-fill took {dt:.1f}s pending={r2.json().get('pending')}")
    assert all(not s for s in r2.json()["sgp"])
    assert dt < 8, f"refused combos re-requested? took {dt:.1f}s"
