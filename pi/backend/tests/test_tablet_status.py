from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ANSWERS = {f"ess-{i}": 1 for i in range(1, 9)}


def _tablet(name: str) -> str:
    return client.post("/api/v1/kiosk/tablets/register", headers=AUTH, json={"name": name}).json()["id"]


def _state(tid: str) -> dict:
    return next(t for t in client.get("/api/v1/kiosk/tablets", headers=AUTH).json() if t["id"] == tid)


def test_live_state_sent_filling_done():
    tid = _tablet("Stav test A")
    assert _state(tid)["state"] is None
    client.post(f"/api/v1/kiosk/tablets/{tid}/open", headers=AUTH, json={"patient_id": "S011"})
    st = _state(tid)
    assert st["state"] == "sent" and st["patient_display"].startswith("S011")
    token = client.post(f"/api/v1/kiosk/tablets/{tid}/poll", headers=AUTH).json()["session"]["token"]
    assert _state(tid)["state"] == "filling"
    r = client.post(f"/api/v1/kiosk/sessions/{token}/submit", headers=AUTH, json={"answers": ANSWERS})
    assert r.status_code == 200
    st = _state(tid)
    assert st["state"] == "done" and st["ess_total"] == 8


def test_cancel_sent_by_mistake():
    tid = _tablet("Stav test B")
    client.post(f"/api/v1/kiosk/tablets/{tid}/open", headers=AUTH, json={"patient_id": "S011"})
    token = client.post(f"/api/v1/kiosk/tablets/{tid}/poll", headers=AUTH).json()["session"]["token"]
    assert client.delete(f"/api/v1/kiosk/tablets/{tid}/session", headers=AUTH).json() == {"cancelled": True}
    assert _state(tid)["state"] == "cancelled"
    # odpovědi ze zrušené relace server nepřijme
    late = client.post(f"/api/v1/kiosk/sessions/{token}/submit", headers=AUTH, json={"answers": ANSWERS})
    assert late.status_code == 410
    assert client.delete(f"/api/v1/kiosk/tablets/{tid}/session", headers=AUTH).status_code == 409
