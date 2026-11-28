from datetime import date

from fastapi.testclient import TestClient

from app.main import app
from app.modules import base, registry

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_modules_list_has_sleep_and_niv():
    mods = {m["id"]: m for m in client.get("/api/v1/modules", headers=AUTH).json()}
    assert {"sleep", "niv"} <= set(mods)
    assert mods["sleep"]["adherence"]["verified"] and not mods["niv"]["adherence"]["verified"]
    assert all(t["source"] for t in mods["niv"]["thresholds"])  # každý práh má zdroj


def test_patient_modules():
    niv = client.get("/api/v1/patients/S081/modules", headers=AUTH).json()
    assert [m["id"] for m in niv] == ["niv"] and niv[0]["has_data"]
    assert "niv_low_spo2" in {f["code"] for f in niv[0]["findings"]}  # příběh: nízká SpO2
    poor = client.get("/api/v1/patients/S082/modules", headers=AUTH).json()[0]
    assert {"low_adherence", "niv_leak"} <= {f["code"] for f in poor["findings"]}
    good = client.get("/api/v1/patients/S080/modules", headers=AUTH).json()[0]
    assert good["findings"] == [] and good["adherence_good"]
    assert [m["id"] for m in client.get("/api/v1/patients/S011/modules", headers=AUTH).json()] == ["sleep"]


def test_summary_rules_deterministic():
    def night(d, usage, spo2):
        return {"effectiveDateTime": d, "code": {"coding": [{"code": "niv-night"}]}, "component": [
            {"code": {"coding": [{"code": "niv-usage"}]}, "valueQuantity": {"value": usage}},
            {"code": {"coding": [{"code": "niv-spo2-mean"}]}, "valueQuantity": {"value": spo2}}]}
    res = {"Observation": [night(f"2026-11-{d:02d}", 6 if d % 2 else 2, 86) for d in range(1, 11)]}
    s = base.summary(res, registry.NIV, date(2026, 11, 11), window=10)
    assert s["adherence_pct"] == 50.0 and s["means"]["niv-spo2-mean"] == 86.0
    assert {f["code"] for f in s["findings"]} == {"low_adherence", "niv_low_spo2"}
    assert base.summary({}, registry.NIV, date(2026, 11, 11))["has_data"] is False
