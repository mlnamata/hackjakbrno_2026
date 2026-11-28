# ruff: noqa: E501
"""Integrační test záznamů proti skutečnému IRIS (falešný FHIR nezná validaci referencí ani profilů R4).

Spuštění: IRIS_TEST_URL=http://127.0.0.1:52773/fhir/r4 IRIS_TEST_USER=SuperUser IRIS_TEST_PASSWORD=SYS pytest -q
tests/test_records_iris.py. Bez IRIS_TEST_URL se přeskočí. Po sobě uklidí.
"""

import os

import pytest

from app import store
from app.config import Settings
from app.fhir import records
from app.fhir.client import FhirClient

URL = os.environ.get("IRIS_TEST_URL")
pytestmark = pytest.mark.skipif(not URL, reason="bez IRIS_TEST_URL")
PID = os.environ.get("IRIS_TEST_PATIENT", "S001")


@pytest.fixture
def iris(monkeypatch):
    s = Settings(fhir_base_url=URL, fhir_user=os.environ.get("IRIS_TEST_USER", ""),
                 fhir_password=os.environ.get("IRIS_TEST_PASSWORD", ""))
    monkeypatch.setattr(records, "_client", lambda: FhirClient(settings=s))
    written: list[tuple[str, str]] = []
    real_save = records.save

    def save(*resources, **kw):
        written.extend((r["resourceType"], r["id"]) for r in resources)
        return real_save(*resources, **kw)

    monkeypatch.setattr(records, "save", save)
    yield
    c = FhirClient(settings=s)
    for rtype, rid in set(written):
        c._client.delete(f"{rtype}/{rid}")
    c.close()


def test_phase1_records_round_trip_on_iris(iris):
    nid = store.save_note(PID, None, "2026-11-28", "Spím špatně 😴", True, False)
    assert any(n["id"] == nid and n["text"] == "Spím špatně 😴" for n in store.list_notes(PID))
    d = store.add_diary(PID, "nemoc", "2026-11-20", None, "chřipka")
    store.extend_sick(d, "2026-11-30", "lekar", "prodloužení")
    assert any(e["id"] == d and e["extended_until"] == "2026-11-30" for e in store.sick_episodes(PID))
    r = store.add_component_request(PID, ["maska M"], "prosím", None)
    assert store.set_component_request_status(r, "done")
    assert store.get_component_request(r)["status"] == "done"
    rx = store.add_prescription(PID, [{"code": "x", "name": "Maska"}], None, r)
    assert store.list_prescriptions(PID)[0]["id"] == rx
    store.set_attr(PID, "driving", "yes")
    assert store.get_attr(PID, "driving") == "yes"
    store.set_contact(PID, "+420777000111", "sestra")
    assert store.patient_by_phone("+420777000111") == PID
    store.add_confirmation(f"{PID}-appt-it", PID, "2026-12-01T09:00:00+01:00")
    assert store.get_confirmation(f"{PID}-appt-it")["status"] == "pending"
    store.save_report({"id": f"{PID}-rep-it1", "patient_id": PID, "title": "Zpráva", "status": "draft", "sections": []})
    assert store.get_report(f"{PID}-rep-it1")["status"] == "draft"


def test_phase2_records_round_trip_on_iris(iris):
    from datetime import date

    from app.domain import ess
    from app.fhir.resources import ess_bundle_resources
    from app.routers.documents import DocumentIn, resource

    # dokument
    did = f"{PID}-doc-it-01"
    d = {"id": did, "patient_id": PID, "title": "Zpráva 😴", "date": "2026-11-28", "text": "text", "signed_by": "MUDr. T",
         "stored": "fhir"}
    store.add_document(d, resource(did, PID, DocumentIn(title=d["title"], date=date(2026, 11, 28), text="text"),
                                   "2026-11-28T10:00:00+00:00"))
    assert any(x["id"] == did for x in store.list_documents(PID))
    # objednávka (RequestGroup + DeviceRequest) a ePoukaz
    oid = f"{PID}-ord-29991231-01"
    store.add_order({"id": oid, "patient_id": PID, "created_at": "2999-12-31T10:00:00+00:00", "created_by": "t",
                     "items": [{"code": "filtry", "label": "Filtry", "qty": 1}], "justification": "j", "warnings": [],
                     "external_id": "SIM1"})
    assert store.list_orders(PID, limit=500)[0]["id"] == oid and store.count_orders(f"{PID}-ord-29991231-") == 1
    e = store.add_epoukaz(PID, {"item": {"code": "filtry", "name": "Filtry", "qty": 1}, "justification": "j"},
                          created_by="t")
    e2 = store.save_epoukaz(e["id"], state="predepsany", number="SIM1", issued_at="2026-11-28T10:00:00+00:00")
    got = store.get_epoukaz(e["id"])
    assert got["number"] == "SIM1" and got["doc"]["item"]["code"] == "filtry" and e2["state"] == got["state"]
    assert any(x["id"] == e["id"] for x in store.list_epoukaz(PID))
    # zprávy
    t = store.create_thread(PID, "jine")
    store.add_message(t, "patient", None, "dotaz 😴")
    store.add_message(t, "staff", "Sestra", "odpověď")
    store.set_thread(t, assigned_to="Sestra")
    store.mark_read(t, "staff")
    th = store.get_thread(t)
    assert [m["author"] for m in th["messages"]] == ["patient", "staff"] and th["assigned_to"] == "Sestra"
    assert th["messages"][1]["read_at"] and store.list_threads(PID, ("answered",))[0]["unread_patient"] == 0
    # předkontrola a odeslání z tabletu
    res = ess_bundle_resources(PID, {f"ess-{i}": 1 for i in range(1, 9)}, ess.score({f"ess-{i}": 1 for i in range(1, 9)}),
                               None, None, "reported", None)
    assert store.add_precheck(PID, None, {"ess_total": 8, "problems": []}, res) == "fhir"
    assert store.latest_precheck(PID)["payload"]["ess_total"] == 8
    store.add_kiosk_submission("tok", PID, 8, "x", None, "fhir", device="tablet")
    assert store.list_kiosk_submissions(5)[0]["patient_id"] == PID
    # protokol PSG
    pid_ = store.add_psg_protocol(PID, "2999-12-31", {"measured_on": "2999-12-31", "exam": "titrace", "rows": []})
    assert store.get_psg_protocol(pid_)["payload"]["exam"] == "titrace"
    assert store.list_psg_protocols(PID)[0]["id"] == pid_
    # příjem z NIS: Patient s hashem RČ
    from app.fhir import codes as c
    store.add_intake("ithash", "S9IT", "test", {"resourceType": "Patient", "id": "S9IT", "gender": "female",
                                                 "birthDate": "1970-01-01",
                                                 "identifier": [{"system": f"{c.BASE}/sid/pseudonym", "value": "S9IT"}]})
    assert store.get_intake("ithash")["patient_id"] == "S9IT" and "S9IT" in store.intake_patient_ids()
    # termíny: vyhledání podle date
    a = {"id": f"{PID}-appt-29991231", "patient_id": PID, "start": "2999-12-31T09:00", "end": "2999-12-31T09:30",
         "minutes": 30, "kind": "kontrola-pap", "resource": "Ambulance 1", "note": "n", "status": "booked"}
    store.save_appointment(a)
    assert store.get_appointment(a["id"])["minutes"] == 30
    assert [x["id"] for x in store.list_appointments("2999-12-31", "2999-12-31T23:59", PID)] == [a["id"]]
    assert store.list_appointments("2999-12-30", "2999-12-31", PID) == []
    assert store.new_appointment_id(PID, a["start"]).endswith("-02")
