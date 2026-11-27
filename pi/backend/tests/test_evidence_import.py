"""#29: REDCap + Excel evidence → MPI → jeden Patient, konflikt vyznačený (vzory data/vzory/)."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
VZORY = Path(__file__).resolve().parents[3] / "data/vzory"


def upload(name: str, kind: str) -> dict:
    with open(VZORY / name, "rb") as f:
        r = client.post("/api/v1/imports", headers=AUTH, files={"file": (name, f)}, data={"kind": kind})
    assert r.status_code == 200, r.text
    return r.json()


def test_redcap_all_matched_by_rc():
    p = upload("redcap_export_zaznamy.csv", "redcap")
    assert p["values"]["records"] == 5 and p["values"]["matched"] == 5
    assert p["values"]["conflicts"] == 0  # vstupní ESS z REDCap je v záznamu (porovnává se se všemi hodnotami)
    assert {x["patient_id"] for x in p["records"]} >= {"S001", "S002"}
    assert all(x["match"]["method"] == "rc" for x in p["records"])
    assert "Hrubá" not in str(p) and "H. A. (1954)" in str(p)  # v náhledu jen iniciály


def test_excel_same_patient_other_spelling_and_conflict():
    p = upload("excel_evidence_spankove_centrum.xlsx", "excel")
    by_row = {x["row"]: x for x in p["records"]}
    s001 = by_row[1]
    assert s001["patient_id"] == "S001" and s001["match"]["method"] == "rc"  # „HRUBÁ Alena“ = S001
    assert any("výška" in c and "157" in c and "158" in c for c in s001["conflicts"])
    assert by_row[3]["patient_id"] and by_row[3]["match"]["method"] == "rc"  # RČ s lomítkem
    assert by_row[5]["patient_id"] is None and by_row[5]["match"]["method"] == "none"  # bez RČ → ručně
    assert any(w["code"] == "needs_manual_match" for w in p["warnings"])
    r = client.post(f"/api/v1/imports/{p['id']}/confirm", headers=AUTH, json={}).json()
    ids = r["fhir_ids"]
    assert "Patient/S001" in ids and "DetectedIssue/S001-alert-data-mismatch-20261127" in ids
    assert len([i for i in ids if i.startswith("Patient/")]) == 4  # nespárovaný řádek se nezapsal


def test_confirmed_patient_keeps_identity_and_gets_source_identifier():
    from app.services import evidence_import

    p = upload("excel_evidence_spankove_centrum.xlsx", "excel")
    res = evidence_import.fhir_resources(p, "test")
    s001 = next(r for r in res if r["resourceType"] == "Patient" and r["id"] == "S001")
    systems = [i["system"] for i in s001["identifier"]]
    assert systems[0].endswith("/sid/pseudonym") and any(s.endswith("/rcis") for s in systems)
    assert {"system": evidence_import.SID["excel"], "value": "row-2"} in s001["identifier"]
