from fastapi.testclient import TestClient

from app import store
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_draft_is_prefilled_from_patient_data():
    d = client.get("/api/v1/patients/S001/order-draft", headers=AUTH).json()
    assert d["patient_display"].startswith("S001") and d["provider"] == "sim"
    assert "G47.3" in d["justification"] and "PAP terapie od" in d["justification"]
    assert {i["code"] for i in d["items"]} == {"maska", "filtry", "hadice", "zvlhcovac", "pristroj"}
    assert client.get("/api/v1/patients/NOPE/order-draft", headers=AUTH).status_code == 404


def test_order_needs_acknowledgement_of_every_warning():
    items = [{"code": "maska", "qty": 1}, {"code": "pristroj", "qty": 1}]  # bez velikosti + přístroj příliš nový
    body = {"patient_id": "S001", "items": items}
    ws = client.post("/api/v1/orders/check", headers=AUTH, json=body).json()["warnings"]
    keys = [w["key"] for w in ws]
    assert "mask_size_missing:maska" in keys and "device_too_new:pristroj" in keys

    r = client.post("/api/v1/orders", headers=AUTH, json={**body, "acknowledged": keys[:1]})
    assert r.status_code == 409 and r.json()["detail"]["error"] == "unacknowledged_warnings"

    r = client.post("/api/v1/orders", headers=AUTH,
                    json={"patient_id": "S001", "items": items, "acknowledged": keys, "signed_by": "sestra (test)"})
    assert r.status_code == 200
    o = r.json()
    assert o["status"] == "sent" and o["provider"] == "sim" and o["external_id"].startswith("SIM")
    assert o["acknowledged"] == keys and o["stored"] in ("fhir", "outbox")
    assert client.get("/api/v1/patients/S001/orders", headers=AUTH).json()[0]["id"] == o["id"]
    assert store.list_deliveries("erecept-sim", 1)[0]["patient_id"] == "S001"

    # stejná položka znovu do 60 dní = nová výstraha „už objednáno“
    again = client.post("/api/v1/orders/check", headers=AUTH, json={"patient_id": "S001", "items": items}).json()
    assert any(w["code"] == "ordered_recently" for w in again["warnings"])


def test_invalid_order_and_request_link():
    assert client.post("/api/v1/orders", headers=AUTH, json={"patient_id": "S001", "items": []}).status_code == 422
    rid = store.add_component_request("S002", ["filtry"], None)
    d = client.post("/api/v1/orders/check", headers=AUTH,
                    json={"patient_id": "S002", "items": [{"code": "filtry", "qty": 1}]}).json()
    r = client.post("/api/v1/orders", headers=AUTH, json={"patient_id": "S002", "items": [{"code": "filtry", "qty": 1}],
                                                          "acknowledged": [w["key"] for w in d["warnings"]],
                                                          "request_id": rid})
    assert r.status_code == 200
    assert next(x for x in store.list_component_requests("S002") if x["id"] == rid)["status"] == "ready"


def test_sukl_without_configuration_refuses(monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "erecept_provider", "sukl")
    d = client.post("/api/v1/orders/check", headers=AUTH,
                    json={"patient_id": "S001", "items": [{"code": "filtry", "qty": 1}]}).json()
    r = client.post("/api/v1/orders", headers=AUTH, json={"patient_id": "S001", "items": [{"code": "filtry", "qty": 1}],
                                                          "acknowledged": [w["key"] for w in d["warnings"]]})
    assert r.status_code == 503 and r.json()["detail"]["error"] == "erecept_not_configured"
