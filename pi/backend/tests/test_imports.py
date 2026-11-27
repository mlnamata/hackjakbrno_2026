from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ROOT = Path(__file__).resolve().parents[3]
V = ROOT / "data/vzory"


def up(name, data=None, **form):
    data = data if data is not None else (V / name).read_bytes()
    return client.post("/api/v1/imports", headers=AUTH, files={"file": (name, data)}, data={"kind": "nox", **form})


def test_pg_json_matched_by_rc_and_confirm_writes_full_table():
    p = up("nox_S001_pg.json").json()
    assert p["patient_id"] == "S001" and p["match"]["method"] == "rc" and p["status"] == "needs_review"
    assert p["values"]["ahi"] == 38.8 and len(p["tables"][0]["rows"]) == 7
    assert client.get(f"/api/v1/imports/{p['id']}", headers=AUTH).json()["id"] == p["id"]
    r = client.post(f"/api/v1/imports/{p['id']}/confirm", headers=AUTH, json={}).json()
    assert r["status"] == "imported" and r["stored"] == "outbox"  # FHIR v testech neběží
    ids = r["fhir_ids"]
    assert "DiagnosticReport/S001-pg-20261030" in ids and "Observation/S001-pg-20261030-ahi" in ids
    assert sum(i.startswith("Observation/S001-pg-20261030-respiracni-udalosti-") for i in ids) == 7
    assert ids[-1] == "Provenance/S001-pg-20261030-prov"


def test_psg_flags_tst_mismatch_and_matches_by_name_dob():
    p = up("nox_S001_psg.json").json()
    assert p["patient_id"] == "S001" and p["match"]["method"] == "name_dob"
    assert any(w["code"] == "tst_mismatch" and "313.4" in w["text"] for w in p["warnings"])


def test_text_report_and_scanned_pdf():
    p = up("nox_S001_pg_report.txt").json()
    assert p["patient_id"] == "S001" and p["values"]["odi"] == 34.6
    scan = (ROOT / "data/zadani/02_Diagnostika_pacienta_zpravy_a_reporty_FIKTIVNI_IDENTITA.pdf").read_bytes()
    s = up("sken.pdf", scan).json()
    assert s["status"] == "needs_ocr"
    assert client.post(f"/api/v1/imports/{s['id']}/confirm", headers=AUTH, json={}).status_code == 422


def test_unknown_patient_needs_manual_then_confirm_with_patient():
    txt = b"Pacient: Nikdo Neznamy    RC:\nDatum zaznamu: 1.1.2026\nAHI 12.0 /h    ODI 10.0 /h"
    p = up("x.txt", txt).json()
    assert p["status"] == "needs_patient" and p["patient_id"] is None
    assert client.post(f"/api/v1/imports/{p['id']}/confirm", headers=AUTH, json={}).status_code == 422
    ok = client.post(f"/api/v1/imports/{p['id']}/confirm", headers=AUTH, json={"patient_id": "S010"})
    assert ok.status_code == 200
