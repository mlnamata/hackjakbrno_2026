"""V3 (#53): import PSG S001 hlásí TST, efektivitu i artefakt TF; nic se neopravuje; DetectedIssue po potvrzení."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.domain import data_quality as dq
from app.main import app
from app.services import imports

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
VZORY = Path(__file__).resolve().parents[3] / "data/vzory"


def upload(name: str) -> dict:
    r = client.post("/api/v1/imports", headers=AUTH, files={"file": (name, (VZORY / name).read_bytes())},
                    data={"kind": "nox"})
    assert r.status_code == 200, r.text
    return r.json()


def test_psg_s001_three_quality_warnings():
    p = upload("nox_S001_psg.json")
    codes = {w["code"] for w in p["warnings"]}
    assert {"tst_mismatch", "efficiency_mismatch", "hr_artifact"} <= codes
    hr = next(w for w in p["warnings"] if w["code"] == "hr_artifact")
    assert "200" in hr["text"] and "29,1" in hr["text"]
    assert p["values"]["tst_min"] == 353 and p["values"]["sleep_efficiency_pct"] == 81.4  # neopraveno
    assert p["quality"]["level"] == "poor" or p["quality"]["score"] < 90


def test_pg_s001_clean_except_position():
    p = upload("nox_S001_pg.json")
    assert {w["code"] for w in p["warnings"]} <= {"missing_position"} and p["quality"]["level"] == "ok"


def test_confirm_writes_detected_issue_linked_to_report():
    from app import store

    p = upload("nox_S001_psg.json")
    res = imports.fhir_resources(store.get_import(p["id"]), "test")
    issue = next(r for r in res if r["resourceType"] == "DetectedIssue")
    assert issue["id"] == "S001-psg-20261110-dq"
    assert issue["implicated"][0]["reference"] == "DiagnosticReport/S001-psg-20261110"
    prov = res[-1]
    assert {"reference": f"DetectedIssue/{issue['id']}"} in prov["target"]


def test_range_check():
    w = dq.check_ranges({"spo2_mean_pct": 191.7, "ahi": 38.8})
    assert len(w) == 1 and w[0]["code"] == "out_of_range" and "191,7" in w[0]["text"]
    assert dq.summary(w)["score"] == 75


def test_table_row_without_values_has_data_absent_reason():
    """Řádek tabulky bez hodnot nesmí mít prázdné component (IRIS by odmítl celý import vyšetření)."""
    from app import store

    p = upload("nox_S001_pg.json")
    stored = store.get_import(p["id"])
    stored["tables"][1]["rows"][1] = ["SpO2 průměr %", None]
    res = imports.fhir_resources(stored, "test")
    row = next(r for r in res if r["id"].endswith("-spo2-2"))
    assert "component" not in row and row["dataAbsentReason"]["text"] == "údaj chybí"
    assert all(r.get("component") != [] for r in res if r["resourceType"] == "Observation")
