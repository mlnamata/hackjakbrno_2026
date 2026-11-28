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


def _kinds(fhir, rtype: str) -> set[str]:
    return {t["code"] for (rt, _), r in fhir.db.items() if rt == rtype for t in r.get("meta", {}).get("tag", [])
            if t["system"] == records.TAG_SYSTEM}


def test_phase2_records_land_in_fhir(fhir):
    doc = client.post("/api/v1/patients/S001/documents", headers=AUTH,
                      json={"title": "Zpráva", "date": "2026-11-27", "text": "text", "signed_by": "MUDr. T"}).json()
    assert records.row_of(fhir.db[("DocumentReference", doc["id"])])["text"] == "text"
    appt = client.post("/api/v1/appointments", headers=AUTH,
                       json={"patient_id": "S001", "start": "2026-12-14T10:00", "resource": "Ambulance 1"}).json()
    assert ("Appointment", appt["id"]) in fhir.db and "appointment" in _kinds(fhir, "Appointment")
    items = [{"code": "filtry", "qty": 1}]
    order = client.post("/api/v1/orders", headers=AUTH, json={"patient_id": "S001", "items": items,
                                                              "acknowledged": [w["key"] for w in client.post(
                                                                  "/api/v1/orders/check", headers=AUTH,
                                                                  json={"patient_id": "S001", "items": items}
                                                              ).json()["warnings"]]}).json()
    group = fhir.db[("RequestGroup", order["id"])]
    assert group["action"][0]["resource"]["reference"] == f"DeviceRequest/{order['id']}-filtry"
    assert ("DeviceRequest", f"{order['id']}-filtry") in fhir.db and "epoukaz" in _kinds(fhir, "DeviceRequest")
    assert client.get("/api/v1/patients/S001/orders", headers=AUTH).json()[0]["id"] == order["id"]
    tok = client.get("/api/v1/patients/S010/app", headers=AUTH).json()["token"]
    t = client.post(f"/api/v1/patient-app/{tok}/threads", headers=AUTH, json={"topic": "jine", "text": "dotaz"}).json()
    assert {"message-thread", "message"} <= _kinds(fhir, "Task") | _kinds(fhir, "Communication")
    assert fhir.db[("Task", f"thread-{t['id']}")]["status"] == "requested"
    staff = client.post(f"/api/v1/threads/{t['id']}/messages", headers=AUTH, json={"text": "odpověď"}).json()
    assert [m["author"] for m in staff["messages"]] == ["patient", "staff"] and staff["status"] == "answered"
    assert client.get("/api/v1/threads/unread-count", headers=AUTH).json()["open"] >= 0


def test_staff_write_is_503_when_fhir_down(fhir):
    fhir.down = True
    r = client.post("/api/v1/patients/S001/documents", headers=AUTH,
                    json={"title": "Zpráva", "date": "2026-11-27", "text": "text"})
    assert r.status_code == 503
    r = client.post("/api/v1/appointments", headers=AUTH,
                    json={"patient_id": "S001", "start": "2026-12-15T10:00", "resource": "Ambulance 1"})
    assert r.status_code == 503


def test_precheck_goes_to_outbox_when_fhir_down(fhir, monkeypatch):
    # čtení při výpadku vrací 503 (PatientView čte deník, atributy…); tady ověřujeme jen zápis, proto čtení vypnout
    monkeypatch.setattr(records, "find", lambda *a, **k: [])
    monkeypatch.setattr(records, "get", lambda *a, **k: None)
    fhir.down = True
    ans = {f"ess-{i}": 1 for i in range(1, 9)}
    r = client.post("/api/v1/patient-app/demo-S002/precheck", headers=AUTH, json={"answers": ans})
    assert r.status_code == 200 and r.json()["stored"] == "outbox"
    kinds = {x["resourceType"] for row in store.pending_outbox(1000) for x in row["payload"]}
    assert {"QuestionnaireResponse", "Basic"} <= kinds  # odpovědi i záznam o odeslání čekají v outboxu
    fhir.down = False
    assert client.post("/api/v1/patient-app/demo-S002/precheck", headers=AUTH, json={"answers": ans}).json()[
        "stored"] == "fhir"
    assert any(r["resourceType"] == "QuestionnaireResponse" and "precheck" in {t["code"] for t in r["meta"]["tag"]}
               for r in fhir.db.values())


def test_phase2_legacy_migration(fhir):
    with store.connect() as conn:
        conn.execute("INSERT INTO kiosk_submissions(id,token,patient_id,submitted_at,device,ess_total,label,bmi,stored)"
                     " VALUES(900,'t','S010','2026-01-01T00:00:00+00:00','tablet',5,'ok',22.0,'fhir')")
        conn.execute("INSERT INTO appointments(id,patient_id,start,end,minutes,kind,resource,note,status,created_by,"
                     "created_at,updated_at) VALUES('S010-appt-20260105','S010','2026-01-05T09:00','2026-01-05T09:30',"
                     "30,'kontrola-pap','Ambulance 1','n','booked','x','2026-01-01','2026-01-01')")
        conn.execute("DELETE FROM settings WHERE key IN ('legacy_migrated:kiosk_submissions',"
                     "'legacy_migrated:appointments')")
    done = migrate_legacy.migrate()
    assert done["kiosk_submissions"] >= 1 and done["appointments"] >= 1
    assert store.get_appointment("S010-appt-20260105")["minutes"] == 30
    assert store.list_kiosk_submissions(5)[0]["device"] == "tablet"
    assert store.new_appointment_id("S010", "2026-01-05T09:00") == "S010-appt-20260105-02"
    assert [a["id"] for a in store.list_appointments("2026-01-05", "2026-01-06", "S010")] == ["S010-appt-20260105"]


def test_reads_survive_fhir_outage_with_last_known_value(fhir):
    """Výpadek IRIS: čtení vrátí poslední známý výsledek, zápis 503, neznámý dotaz 503 (records._stale)."""
    import pytest
    from fastapi import HTTPException

    records._last.clear()  # bez čtení z dřívějších testů modulu
    store.set_attr("S001", "driving", "yes")
    assert store.get_attr("S001", "driving") == "yes"
    fhir.down = True
    records.drop_cache()  # i po vypršení cache druhu
    assert store.get_attr("S001", "driving") == "yes"
    with pytest.raises(HTTPException) as e:
        store.list_notes("S002")  # druh, který se ještě nečetl
    assert e.value.status_code == 503


def test_per_patient_reads_use_one_query_per_kind(fhir, monkeypatch):
    """Přehled pacientů: deník/atributy všech pacientů jedním dotazem na druh, zápis cache zahodí."""
    calls = []
    real = records._search
    monkeypatch.setattr(records, "_search", lambda rtype, q: calls.append(q) or real(rtype, q))
    records.drop_cache()
    store.set_attr("S001", "driving", "yes")
    for pid in ("S001", "S002", "S003"):
        store.get_attr(pid, "driving")
    assert len(calls) == 1
    store.set_attr("S002", "driving", "no")
    assert store.get_attr("S002", "driving") == "no" and len(calls) == 2
