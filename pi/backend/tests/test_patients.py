"""API pacientů nad syntetickými bundly musí sedět s ukázkami od Claude-1 (shared/contracts/examples)."""

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.domain.alerts import AlertInput, Night, evaluate
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
EX = Path(__file__).resolve().parents[3] / "shared/contracts/examples"


def ex(name):
    return json.loads((EX / name).read_text(encoding="utf-8"))


def test_patients_match_examples():
    got = {r["id"]: r for r in client.get("/api/v1/patients", headers=AUTH).json()}
    want = {r["id"]: r for r in ex("patients.json")}
    assert set(want) <= set(got) and set(got) - set(want) == {"S080", "S081", "S082"}  # + modul NIV (docs/30)
    for pid, w in want.items():
        g = got[pid]
        for key in ("display", "severity", "ahi_diag", "ahi_residual", "ess_last", "on_pap", "adherence_30d_pct",
                    "adherence_category", "next_visit"):
            assert g[key] == w[key], (pid, key, g[key], w[key])
        assert sorted(a["code"] for a in g["alerts"]) == sorted(a["code"] for a in w["alerts"]), pid


def test_detail_summary_nightly_timeline():
    d = client.get("/api/v1/patients/S002", headers=AUTH).json()
    assert d["device"]["serial"] == ex("patient-S002.json")["device"]["serial"]
    s = client.get("/api/v1/patients/S011/pap/summary", headers=AUTH).json()
    assert s["pct_ge4h"] == ex("pap-summary-S011.json")["pct_ge4h"] and s["category"] == "poor"
    n = client.get("/api/v1/patients/S002/pap/nightly?days=90", headers=AUTH).json()
    assert len(n) == len(ex("pap-nightly-S002.json"))
    t = client.get("/api/v1/patients/S001/timeline", headers=AUTH).json()
    assert {e["kind"] for e in t} >= {"questionnaire", "diagnostics", "device"}
    assert client.get("/api/v1/patients/NOPE", headers=AUTH).status_code == 404


def test_alerts_sorted_and_ack_keeps_history():
    alerts = client.get("/api/v1/alerts", headers=AUTH).json()
    assert alerts and [a["severity"] for a in alerts] == sorted(
        [a["severity"] for a in alerts], key={"high": 0, "medium": 1, "low": 2}.get)
    assert {"non_use", "high_leak", "residual_ahi", "missing_data"} <= {a["code"] for a in alerts}
    first = alerts[0]["id"]
    assert client.post(f"/api/v1/alerts/{first}/ack", headers=AUTH, json={"note": "voláno"}).status_code == 200
    assert first not in {a["id"] for a in client.get("/api/v1/alerts", headers=AUTH).json()}
    hist = {a["id"]: a for a in client.get("/api/v1/alerts?status=all", headers=AUTH).json()}
    assert hist[first]["status"] == "acknowledged" and hist[first]["note"] == "voláno"


def test_filters_and_overview():
    new = client.get("/api/v1/patients?new_on_pap=true", headers=AUTH).json()
    assert "S001" in {r["id"] for r in new}
    o = client.get("/api/v1/analytics/overview", headers=AUTH).json()
    assert o["patients"] == 65 and o["today"] == "2026-11-27" and o["open_alerts"] > 0


def test_new_patient_non_use_after_two_nights_only():
    from datetime import date
    today = date(2026, 11, 27)
    bad = {date(2026, 11, 25): Night(date(2026, 11, 25), 1.0), date(2026, 11, 26): Night(date(2026, 11, 26), 2.0)}
    assert "non_use" in {a.code for a in evaluate(AlertInput(today, date(2026, 11, 10), bad))}
    old = {**bad, date(2026, 11, 24): Night(date(2026, 11, 24), 6.5)}  # 3. noc dobrá → u starého pacienta nic
    assert "non_use" not in {a.code for a in evaluate(AlertInput(today, date(2026, 6, 1), old))}


def test_driving_status_endpoint_creates_worklist_alert():
    """#54: po nastavení „profesionální řidič“ má neadherentní pacient s těžkou OSA ve worklistu driving_risk."""
    from app import store

    pid = "S011"  # těžká OSA, nepoužívá přístroj
    assert client.get(f"/api/v1/patients/{pid}/driving", headers=AUTH).json()["status"] == "unknown"
    assert not any(a["code"] == "driving_risk" for a in client.get("/api/v1/alerts", headers=AUTH).json())
    put = client.put(f"/api/v1/patients/{pid}/driving", headers=AUTH, json={"status": "professional"})
    assert put.status_code == 200
    alerts = [a for a in client.get("/api/v1/alerts", headers=AUTH).json() if a["code"] == "driving_risk"]
    assert [a["patient_id"] for a in alerts] == [pid] and alerts[0]["severity"] == "high"
    assert client.put(f"/api/v1/patients/{pid}/driving", headers=AUTH, json={"status": "x"}).status_code == 422
    assert client.put("/api/v1/patients/S999/driving", headers=AUTH, json={"status": "b"}).status_code == 404
    client.put(f"/api/v1/patients/{pid}/driving", headers=AUTH, json={"status": "unknown"})
    assert store.get_attr(pid, "driving") is None
