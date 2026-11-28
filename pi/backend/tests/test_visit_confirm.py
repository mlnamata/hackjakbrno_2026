from datetime import date, timedelta

from fastapi.testclient import TestClient

from app import store
from app.main import app
from app.routers import visit_confirm as vc

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_only_ok_counts():
    for t in ("OK", "ok", " Ok. ", "OK!"):
        assert vc.is_ok_reply(t), t
    for t in ("OK přijdu", "ano", "o.k.", "", "NE", "okay"):
        assert not vc.is_ok_reply(t), t


def _book(days_ahead: int) -> dict:
    today = date.fromisoformat(client.get("/api/v1/appointments/meta", headers=AUTH).json()["today"])
    day = today + timedelta(days=days_ahead)
    while day.weekday() >= 5:
        day += timedelta(days=1)
    slots = client.get("/api/v1/appointments/slots", headers=AUTH, params={"day": day.isoformat()}).json()
    resource, free = next((r, f) for r, f in slots["resources"].items() if f)
    r = client.post("/api/v1/appointments", headers=AUTH,
                    json={"patient_id": "S013", "start": free[0], "kind": "kontrola-pap", "resource": resource,
                          "notify": False})
    assert r.status_code == 200, r.text
    return r.json()


def test_dispatch_reply_ok_and_unclear():
    a = _book(3)
    sent = client.post("/api/v1/visit-confirmations/dispatch", headers=AUTH).json()["sent"]
    assert any(x["appointment_id"] == a["id"] and x["status"] == "delivered" for x in sent)
    again = client.post("/api/v1/visit-confirmations/dispatch", headers=AUTH).json()["sent"]
    assert not any(x["appointment_id"] == a["id"] for x in again)  # každý termín jen jednou
    assert store.get_confirmation(a["id"])["status"] == "pending"

    r = client.post("/api/v1/sim/sms-sim/reply", headers=AUTH, json={"patient_id": "S013", "text": "přijdu"})
    assert r.json()["status"] == "unclear"
    r = client.post("/api/v1/sim/sms-sim/reply", headers=AUTH, json={"patient_id": "S013", "text": "ok"})
    assert r.json() == {"status": "confirmed", "appointment_id": a["id"]}
    listed = client.get("/api/v1/appointments", headers=AUTH,
                        params={"from": a["start"][:10], "to": a["start"][:10] + "T23:59"}).json()
    assert next(x for x in listed if x["id"] == a["id"])["confirmation"] == "confirmed"


def test_inbound_by_phone_and_unknown_sender():
    assert client.post("/api/v1/sms/inbound", headers=AUTH, json={"from": "+420700000001", "text": "OK"}).json() == {
        "status": "unknown_sender"}
    store.set_contact("S014", "+420777123456", "test")
    assert client.post("/api/v1/sms/inbound", headers=AUTH,
                       json={"from": "777 123 456", "text": "OK"}).json()["status"] in ("no_pending", "confirmed")
