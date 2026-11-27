"""#26: import nočních dat PAP (prismaTS CSV S002, AirView CSV S011) → náhled → FHIR noci."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.importers import pap
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
VZORY = Path(__file__).resolve().parents[3] / "data/vzory"


def upload(name: str, kind: str) -> dict:
    with open(VZORY / name, "rb") as f:
        r = client.post("/api/v1/imports", headers=AUTH, files={"file": (name, f, "text/csv")}, data={"kind": kind})
    assert r.status_code == 200, r.text
    return r.json()


def test_prismats_s002_matches_report_and_converts_hpa():
    p = upload("prismats_S002_noci.csv", "prismacloud")
    assert p["patient_id"] == "S002" and p["match"]["method"] == "name_dob"
    s = p["pap_summary"]
    assert (s["nights_total"], s["nights_used"], s["nights_ge4h"]) == (365, 292, 291)  # = report prismaCLOUD
    assert round(s["pct_ge4h"]) == 80 and s["category"] == "good" and s["vzp_code"]["code"] == "99979"
    assert s["entitlements"]["filtry"]["entitled_now"] is True  # 4 roky od výdeje
    assert 7.0 < p["nights"][0]["pressure_median"] < 7.3  # 7,0 hPa → cm H2O
    assert any(w["code"] == "unit_converted" for w in p["warnings"])
    r = client.post(f"/api/v1/imports/{p['id']}/confirm", headers=AUTH, json={}).json()
    assert r["status"] == "imported" and len(r["fhir_ids"]) == 365 + 2
    assert r["fhir_ids"][0] == "Observation/S002-papnight-20251116" and r["provenance_id"].endswith("-prov")


def test_airview_s011_poor_adherence():
    p = upload("airview_S011_compliance.csv", "airview")
    assert p["patient_id"] == "S011" and p["pap_summary"]["category"] == "poor"
    assert any(w["code"] == "short_history" for w in p["warnings"])


def test_bad_file_is_422():
    r = client.post("/api/v1/imports", headers=AUTH, files={"file": ("x.csv", b"a,b\n1,2\n", "text/csv")},
                    data={"kind": "airview"})
    assert r.status_code == 422


def test_duplicate_nights_are_reported_not_fixed():
    data = (VZORY / "airview_S011_compliance.csv").read_bytes()
    line = data.splitlines()[1]
    p = pap.parse("airview", data + line + b"\n")
    assert any(w["code"] == "duplicate_nights" for w in p.warnings)


def test_prismats_with_windows_line_endings():
    raw = (VZORY / "prismats_S002_noci.csv").read_bytes().replace(b"\r\n", b"\n")
    p = pap.parse("prismacloud", raw.replace(b"\n", b"\r\n"))
    assert len(p.nights) == 365 and p.identity["birth_date"] == "1966-05-01"


def test_imported_resources_render_in_patient_view():
    from datetime import date

    from app.services import datastore, pap_import
    from app.services.patient_view import PatientView

    p = upload("airview_S011_compliance.csv", "airview")
    res = datastore.snapshot()["S011"]
    new = pap_import.fhir_resources(p, "test")
    merged = {**res, "Observation": res["Observation"] + [r for r in new if r["resourceType"] == "Observation"]}
    d = PatientView(merged, date(2026, 11, 27)).detail()  # dřív KeyError na effectivePeriod
    assert d["id"] == "S011"
