from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_private_and_shared_notes():
    tok = client.get("/api/v1/patients/S010/app", headers=AUTH).json()["token"]
    base = f"/api/v1/patient-app/{tok}/notes"
    assert client.post(base, headers=AUTH, json={"text": ""}).status_code == 422
    assert client.post(base, headers=AUTH, json={"text": "x" * 2001}).status_code == 422
    private = client.post(base, headers=AUTH, json={"text": "jen pro mě"}).json()
    shared = client.post(base, headers=AUTH,
                         json={"text": "Maska tlačí na nose", "shared": True, "for_visit": True}).json()
    assert private["shared"] is False and shared["for_visit"] is True
    staff = client.get("/api/v1/patients/S010/notes", headers=AUTH).json()
    assert [n["id"] for n in staff] == [shared["id"]]  # soukromou personál nevidí
    upd = client.put(f"{base}/{private['id']}", headers=AUTH, json={"text": "už sdílím", "shared": True}).json()
    assert upd["text"] == "už sdílím" and len(client.get("/api/v1/patients/S010/notes", headers=AUTH).json()) == 2
    assert client.delete(f"{base}/{shared['id']}", headers=AUTH).json() == {"deleted": True}
    assert shared["id"] not in [n["id"] for n in client.get(base, headers=AUTH).json()]
    assert client.delete(f"{base}/{shared['id']}", headers=AUTH).status_code == 404
