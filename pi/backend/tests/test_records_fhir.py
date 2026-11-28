"""Pacientské záznamy žijí ve FHIR, ne v SQLite (#82)."""

from fastapi.testclient import TestClient

from app import store
from app.fhir import migrate_legacy, records
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def _base() -> str:
    tok = client.get("/api/v1/patients/S010/app", headers=AUTH).json()["token"]
    return f"/api/v1/patient-app/{tok}/notes"


def test_note_lands_in_fhir_and_reads_back(fhir):
    n = client.post(_base(), headers=AUTH, json={"text": "ahoj", "shared": True}).json()
    res = fhir.db[("Basic", f"note-{n['id']}")]
    assert {"system": records.TAG_SYSTEM, "code": "patient-note"} in res["meta"]["tag"]
    assert records.row_of(res)["text"] == "ahoj"
    assert [x for x in client.get(_base(), headers=AUTH).json() if x["id"] == n["id"]] == [n]


def test_emoji_roundtrip(fhir):
    n = client.post(_base(), headers=AUTH, json={"text": "spím 😴"}).json()
    assert [x["text"] for x in client.get(_base(), headers=AUTH).json() if x["id"] == n["id"]] == ["spím 😴"]


def test_fhir_down_is_503(fhir):
    fhir.down = True
    assert client.post(_base(), headers=AUTH, json={"text": "x"}).status_code == 503


def test_legacy_migration(fhir):
    with store.connect() as conn:
        conn.execute("INSERT INTO patient_notes(id,patient_id,created_at,updated_at,note_date,text,shared,for_visit) "
                     "VALUES(900,'S010','2026-01-01T00:00:00+00:00','2026-01-01T00:00:00+00:00','2026-01-01','stará',1,0)")
        conn.execute("DELETE FROM settings WHERE key='legacy_migrated:patient_notes'")
    assert migrate_legacy.migrate()["patient_notes"] >= 1
    assert records.row_of(fhir.db[("Basic", "note-900")])["text"] == "stará"
    before = len(fhir.db)
    assert "patient_notes" not in migrate_legacy.migrate()
    assert len(fhir.db) == before
    assert store.save_note("S010", None, "2026-01-02", "nová", False, False) > 900
