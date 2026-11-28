import json

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_send_sleep_summary_to_simulator():
    r = client.post("/api/v1/connectors/mdtcore/send", params={"patient_id": "S001"}, headers=AUTH)
    assert r.status_code == 200 and r.json()["status"] == "delivered" and r.json()["mdtcore_patient_id"] == "P03"
    inbox = client.get("/api/v1/sim/mdtcore/inbox", headers=AUTH).json()
    bundle = json.loads(inbox[0]["payload"])
    ids = [e["resource"]["id"] for e in bundle["entry"]]
    assert ids[0] == "P03-sleep-osa" and "P03-sleep-ahi" in ids and ids[-1] == "P03-sleep-prov"
    cond = bundle["entry"][0]["resource"]
    assert cond["code"]["coding"][0]["code"] == "G47.3" and cond["subject"]["reference"] == "Patient/P03"
    assert "S001" not in json.dumps([e["resource"] for e in bundle["entry"][:-1]])  # u MDTcore jen jejich ID
    assert "Hrubá" not in inbox[0]["payload"]


def test_unmapped_patient_is_not_sent():
    r = client.post("/api/v1/connectors/mdtcore/send", params={"patient_id": "S011"}, headers=AUTH)
    assert r.status_code == 404
