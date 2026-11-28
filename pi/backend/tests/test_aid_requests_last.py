from fastapi.testclient import TestClient

from app import store
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
TOKEN = "demo-S013"


def test_offer_by_last_prescription_and_request_details():
    store.add_prescription("S013", [{"product_id": 1, "name": "ResMed AirFit F20", "category": "maska", "size": "M",
                                     "qty": 1}], None, None)
    got = client.get(f"/api/v1/patient-app/{TOKEN}/components", headers=AUTH).json()
    comps = {c["code"]: c for c in got["components"]}
    assert comps["maska"]["last"]["product"] == "ResMed AirFit F20" and comps["maska"]["last"]["size"] == "M"
    r = client.post(f"/api/v1/patient-app/{TOKEN}/component-requests", headers=AUTH,
                    json={"components": ["maska", "filtry"], "change": ["filtry"]})
    assert r.status_code == 200
    d = r.json()["details"]
    assert d["maska"]["same_as_last"] is True and d["maska"]["last"]["size"] == "M"
    assert d["filtry"]["same_as_last"] is False

    rows = client.get("/api/v1/component-requests", headers=AUTH).json()
    mine = next(x for x in rows if x["id"] == r.json()["id"])
    assert mine["details"]["maska"]["last"]["product"] == "ResMed AirFit F20" and "due" in mine


def test_list_depth_filters():
    rid = client.post(f"/api/v1/patient-app/{TOKEN}/component-requests", headers=AUTH,
                      json={"components": ["hadice"]}).json()["id"]
    client.post(f"/api/v1/component-requests/{rid}/status", headers=AUTH, json={"status": "done", "notify_sms": False})
    active = {x["id"] for x in client.get("/api/v1/component-requests", headers=AUTH).json()}
    every = {x["id"] for x in client.get("/api/v1/component-requests", headers=AUTH, params={"status": "all"}).json()}
    recent = {x["id"] for x in client.get("/api/v1/component-requests", headers=AUTH,
                                         params={"status": "all", "days": 30}).json()}
    assert rid not in active and rid in every and rid in recent
