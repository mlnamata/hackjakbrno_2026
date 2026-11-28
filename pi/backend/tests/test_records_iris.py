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
