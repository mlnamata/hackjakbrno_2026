from fastapi.testclient import TestClient

from app import store
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def _reg(name="Ambulance 2", tid=None):
    return client.post("/api/v1/kiosk/tablets/register", headers=AUTH, json={"name": name, "id": tid}).json()


def test_tablet_flow_open_and_poll_once():
    t = _reg()
    assert client.post(f"/api/v1/kiosk/tablets/{t['id']}/poll", headers=AUTH).json() == {"session": None}
    listed = [x for x in client.get("/api/v1/kiosk/tablets", headers=AUTH).json() if x["id"] == t["id"]][0]
    assert listed["name"] == "Ambulance 2" and listed["online"] and not listed["waiting"]
    r = client.post(f"/api/v1/kiosk/tablets/{t['id']}/open", headers=AUTH, json={"patient_id": "S001"})
    assert r.status_code == 200 and r.json()["tablet"] == "Ambulance 2"
    got = client.post(f"/api/v1/kiosk/tablets/{t['id']}/poll", headers=AUTH).json()["session"]
    assert got["token"] == r.json()["token"] and got["url"] == f"/dotaznik/{got['token']}"
    assert store.get_kiosk_session(got["token"])["device"] == "Ambulance 2"  # název tabletu v přehledu odeslaných
    assert client.post(f"/api/v1/kiosk/tablets/{t['id']}/poll", headers=AUTH).json() == {"session": None}  # jen jednou


def test_register_keeps_id_and_rejects_unknown_and_offline():
    t = _reg("A")
    assert _reg("B", t["id"])["id"] == t["id"]
    assert client.post("/api/v1/kiosk/tablets/nope/poll", headers=AUTH).status_code == 404
    assert client.post("/api/v1/kiosk/tablets/nope/open", headers=AUTH, json={"patient_id": "S001"}).status_code == 404
    with store.connect() as conn:
        conn.execute("UPDATE kiosk_tablets SET last_seen='2020-01-01T00:00:00+00:00' WHERE id=?", (t["id"],))
    assert client.post(f"/api/v1/kiosk/tablets/{t['id']}/open", headers=AUTH,
                       json={"patient_id": "S001"}).status_code == 409
    assert client.post("/api/v1/kiosk/tablets/register", headers=AUTH, json={"name": "   "}).status_code == 422


def test_demo_session_on_tablet():
    t = _reg("Porota")
    opened = client.post(f"/api/v1/kiosk/tablets/{t['id']}/open", headers=AUTH, json={"patient_id": "demo"})
    assert opened.json()["token"] == "demo"
    assert client.post(f"/api/v1/kiosk/tablets/{t['id']}/poll", headers=AUTH).json()["session"]["token"] == "demo"


def test_same_name_reuses_tablet():
    a = _reg("Anoj")
    assert _reg("  anoj ")["id"] == a["id"]
    listed = client.get("/api/v1/kiosk/tablets", headers=AUTH).json()
    assert len([x for x in listed if x["name"].lower() == "anoj"]) == 1
