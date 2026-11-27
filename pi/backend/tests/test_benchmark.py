import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ROOT = Path(__file__).resolve().parents[3]


def test_vozp_copy_matches_source():
    src = json.loads((ROOT / "data/externi/vozp_agregaty.json").read_text(encoding="utf-8"))
    assert json.loads((ROOT / "pi/backend/app/seed/vozp_agregaty.json").read_text(encoding="utf-8")) == src


def test_benchmark_center_vs_vozp():
    body = client.get("/api/v1/analytics/benchmark", headers=AUTH).json()
    assert body["vozp"]["pacientu"] == 4263
    c = body["center"]
    assert c["pacientu"] == 62 and c["dg_G473_pct"] == 100.0 and 40 < c["vek_prumer"] < 75
    assert 0 < c["s_pristrojem_pct"] <= 100 and c["dny_k_pristroji_median"] > 0
    row = next(r for r in body["comparison"] if r["label"] == "S přístrojem PAP")
    assert row["vozp"] == 32.6 and row["center"] == c["s_pristrojem_pct"]


def test_cohort_filters():
    allp = client.get("/api/v1/analytics/cohort", headers=AUTH).json()
    assert len(allp) == 62
    rows = client.get("/api/v1/analytics/cohort", params={"ahi_min": 30, "adherence_max": 50}, headers=AUTH).json()
    assert rows and all(r["ahi_diag"] >= 30 and r["adherence_30d_pct"] <= 50 for r in rows)
    assert {"S011", "S012"} <= {r["id"] for r in rows}  # těžká OSA a přestávají používat přístroj
    old = client.get("/api/v1/analytics/cohort", params={"age_min": 70, "on_pap": "true"}, headers=AUTH).json()
    assert all(r["age"] >= 70 and r["on_pap"] for r in old)
