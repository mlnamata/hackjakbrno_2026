"""Výsledkový list vyšetření ve formě FN Brno (#93)."""

import base64
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services import imports

c = TestClient(app, headers={"Authorization": "Bearer test-token"})
VZORY = Path(__file__).resolve().parents[3] / "data" / "vzory"


def test_studies_list_and_sheet_from_fhir():
    lst = c.get("/api/v1/patients/S001/studies").json()
    assert {s["kind"] for s in lst} >= {"pg", "psg"} and lst == sorted(lst, key=lambda s: s["date"], reverse=True)
    s = c.get("/api/v1/patients/S001/studies/S001-psg-20261110").json()
    assert s["values"]["tst_min"] == 353 and s["values"]["sleep_efficiency_pct"] == 81.4
    arch = next(t for t in s["tables"] if t["key"] == "architektura_spanku")
    assert arch["rows"][0] == ["NREM1", 108.4, 34.6]
    assert s["patient"]["name"] == "Alena Hrubá" and s["patient"]["neck_cm"] == 34
    assert c.get("/api/v1/patients/S001/studies/neexistuje").status_code == 404
    assert c.get("/api/v1/patients/S999/studies").status_code == 404


def test_import_keeps_full_export_as_presented_form():
    p = imports.create_preview("nox", "nox_S001_psg.json", (VZORY / "nox_S001_psg.json").read_bytes(), "S001")
    assert p["sheet"]["sleep_architecture"]["efektivita_pct"] == 81.4 and "patient" not in p["sheet"]
    rep = next(r for r in imports.fhir_resources(p, "test") if r["resourceType"] == "DiagnosticReport")
    sheet = json.loads(base64.b64decode(rep["presentedForm"][0]["data"]))
    assert sheet["spo2_distribution"][0]["rozsah"] == "<90%" and sheet["plms"]["index_h"] == 0
