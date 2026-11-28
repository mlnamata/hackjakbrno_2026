"""#72: synchronizace kalendáře s NIS přes konektor: odchozí SIU/FHIR, příjem z NIS bez ozvěny zpět, varování."""

import json

from fastapi.testclient import TestClient

from app import store
from app.connectors import registry
from app.connectors.base import NisAppointment
from app.connectors.nis_a_hl7v2 import build_siu, parse_siu
from app.connectors.nis_b_fhir import build_appointment, parse_appointment
from app.main import app
from app.routers.calendar import _rc

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def _appt(rc, **kw):
    base = {"rc": rc, "start": "2026-12-14T09:00", "end": "2026-12-14T09:30", "status": "booked",
            "kind": "kontrola-pap", "title": "Kontrola PAP", "resource": "Ambulance 1", "filler_id": "AMIS-77"}
    return NisAppointment(**{**base, **kw})


def test_siu_and_fhir_roundtrip():
    a = _appt("5453014170", placer_id="S001-appt-20261214", event="moved")
    msg = build_siu(a)
    assert "SIU^S13" in msg and "PID|1||5453014170^^^RCIS" in msg and "Booked" in msg
    back = parse_siu(msg)
    assert (back.rc, back.start, back.end, back.kind, back.resource, back.placer_id, back.filler_id, back.event) == \
        ("5453014170", a.start, a.end, "kontrola-pap", "Ambulance 1", a.placer_id, "AMIS-77", "moved")
    assert parse_siu(build_siu(_appt("1", event="cancelled", status="cancelled"))).status == "cancelled"
    f = parse_appointment(json.dumps({**build_appointment(a), "id": "B-1"}))
    assert (f.rc, f.start, f.placer_id, f.filler_id, f.status) == ("5453014170", a.start, a.placer_id, "B-1", "booked")


def test_outbound_on_book_and_cancel():
    registry.set_active("nis-a")
    r = client.post("/api/v1/appointments", headers=AUTH, json={
        "patient_id": "S016", "start": "2026-12-15T13:00", "resource": "Ambulance 2", "notify": False}).json()
    assert r["nis"] == "delivered"
    msg = store.list_deliveries("nis-a", 1)[0]["payload"]
    assert "SIU^S12" in msg and f"SCH|{r['id']}|" in msg and _rc("S016") in msg
    assert client.delete(f"/api/v1/appointments/{r['id']}?notify=false", headers=AUTH).json()["nis"] == "delivered"
    assert "SIU^S15" in store.list_deliveries("nis-a", 1)[0]["payload"]


def test_inbound_from_amis_creates_moves_cancels_without_echo():
    registry.set_active("nis-a")
    rc = _rc("S017")
    sent = len(store.list_deliveries("nis-a", 500))
    post = lambda m: client.post("/api/v1/nis/appointments", headers=AUTH, content=m)  # noqa: E731
    r = post(build_siu(_appt(rc, filler_id="AMIS-1001", start="2026-12-16T10:00", end="2026-12-16T10:30")))
    assert r.status_code == 200 and r.json()["status"] == "created"
    aid = r.json()["appointment"]["id"]
    assert aid == "S017-nis-AMIS-1001" and r.json()["appointment"]["note"].startswith("Z NIS")
    moved = post(build_siu(_appt(rc, filler_id="AMIS-1001", event="moved", start="2026-12-16T11:00",
                                 end="2026-12-16T11:30"))).json()
    assert moved["status"] == "updated" and moved["appointment"]["id"] == aid
    assert moved["appointment"]["start"] == "2026-12-16T11:00"
    gone = post(build_siu(_appt(rc, filler_id="AMIS-1001", event="cancelled", status="cancelled",
                                start="2026-12-16T11:00", end="2026-12-16T11:30"))).json()
    assert gone["status"] == "cancelled"
    assert len(store.list_deliveries("nis-a", 500)) == sent  # příjem z NIS se neposílá zpět
    # náš termín změněný v AMIS (placer ID = naše ID) se aktualizuje, nevznikne duplikát
    own = client.post("/api/v1/appointments", headers=AUTH, json={
        "patient_id": "S017", "start": "2026-12-17T09:00", "resource": "Ambulance 1", "notify": False}).json()
    upd = post(build_siu(_appt(rc, placer_id=own["id"], filler_id="AMIS-2", event="moved",
                               start="2026-12-17T10:00", end="2026-12-17T10:30"))).json()
    assert upd["appointment"]["id"] == own["id"] and upd["appointment"]["start"] == "2026-12-17T10:00"


def test_inbound_conflict_warns_fhir_variant_and_errors():
    rc = _rc("S018")
    client.post("/api/v1/appointments", headers=AUTH, json={
        "patient_id": "S019", "start": "2026-12-18T09:00", "resource": "Ambulance 1", "notify": False})
    res = {**build_appointment(_appt(rc, start="2026-12-18T09:00", end="2026-12-18T09:30")), "id": "B-55"}
    r = client.post("/api/v1/nis/appointments?nis=nis-b", headers=AUTH, content=json.dumps(res)).json()
    assert r["status"] == "created" and r["warnings"]  # kolize v Ambulanci 1 se uloží a ukáže, neopraví se
    assert client.post("/api/v1/nis/appointments", headers=AUTH, content="nesmysl").status_code == 422
    unknown = build_siu(_appt("0000000000"))
    assert client.post("/api/v1/nis/appointments", headers=AUTH, content=unknown).status_code == 404
    assert client.post("/api/v1/nis/appointments?nis=x", headers=AUTH, content=unknown).status_code == 404


def test_todos_crud():
    t = client.post("/api/v1/todos", headers=AUTH, json={"text": "Zavolat servis PAP", "due": "2026-11-20"}).json()
    client.post("/api/v1/todos", headers=AUTH, json={"text": "Objednat masky"})
    lst = client.get("/api/v1/todos", headers=AUTH).json()
    mine = next(x for x in lst["open"] if x["id"] == t["id"])
    assert mine["overdue"] and not mine["done"]
    assert lst["open"].index(mine) < next(i for i, x in enumerate(lst["open"]) if x["due"] is None)
    done = client.patch(f"/api/v1/todos/{t['id']}", headers=AUTH, json={"done": True}).json()
    assert done["done"] and done["done_at"] and not done["overdue"]
    assert client.patch(f"/api/v1/todos/{t['id']}", headers=AUTH, json={"due": ""}).json()["due"] is None
    assert any(x["id"] == t["id"] for x in client.get("/api/v1/todos", headers=AUTH).json()["done"])
    assert client.delete(f"/api/v1/todos/{t['id']}", headers=AUTH).status_code == 200
    assert client.patch(f"/api/v1/todos/{t['id']}", headers=AUTH, json={"done": False}).status_code == 404
    assert client.post("/api/v1/todos", headers=AUTH, json={"text": ""}).status_code == 422


def test_example_message_is_accepted_for_both_nis():
    for nis in ("nis-a", "nis-b"):
        ex = client.get(f"/api/v1/sim/nis/appointment-example?nis={nis}", headers=AUTH).json()
        r = client.post(f"/api/v1/nis/appointments?nis={nis}", headers=AUTH, content=ex["payload"]).json()
        assert r["status"] == "created" and r["appointment"]["patient_id"] == ex["patient_id"]


def test_todo_author_from_web_proxy_headers():
    who = {**AUTH, "x-staff-user": "sestra", "x-staff-role": "nurse", "x-staff-label": "Sestra"}
    t = client.post("/api/v1/todos", headers=who, json={"text": "Doplnit papíry"}).json()
    assert t["created_by"] == "Sestra"
    doc = {**AUTH, "x-staff-user": "lekar", "x-staff-label": "L%C3%A9ka%C5%99"}  # proxy posílá popisek URL-kódovaný
    done = client.patch(f"/api/v1/todos/{t['id']}", headers=doc, json={"done": True}).json()
    assert done["done_by"] == "Lékař" and done["created_by"] == "Sestra"
    assert client.post("/api/v1/todos", headers=AUTH, json={"text": "bez webu"}).json()["created_by"] is None
