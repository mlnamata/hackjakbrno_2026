import base64

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_save_document_to_record():
    body = {"title": "Lékařská zpráva", "date": "2026-11-27", "text": "ZPRÁVA\nESS 8 b.", "signed_by": "MUDr. Test"}
    r = client.post("/api/v1/patients/S001/documents", headers=AUTH, json=body)
    assert r.status_code == 200 and r.json()["stored"] in ("fhir", "outbox")
    doc = client.get("/api/v1/patients/S001/documents", headers=AUTH).json()[0]
    assert doc["id"] == r.json()["id"] and doc["text"] == body["text"]
    assert client.post("/api/v1/patients/S999/documents", headers=AUTH, json=body).status_code == 404
    assert client.post("/api/v1/patients/S001/documents", headers=AUTH, json={**body, "text": ""}).status_code == 422


def test_resource_shape_and_ai_flag():
    from datetime import date

    from app.routers.documents import DocumentIn, resource
    res = resource("S001-doc-x", "S001", DocumentIn(title="T", date=date(2026, 11, 27), text="Ahoj", ai=True), "now")
    assert res["resourceType"] == "DocumentReference" and res["docStatus"] == "final"
    assert base64.b64decode(res["content"][0]["attachment"]["data"]).decode() == "Ahoj"
    assert res["meta"]["security"][0]["code"] == "AIAST"
