from fastapi.testclient import TestClient

from app.main import app

H = {"Authorization": "Bearer test-token"}


def test_directory_is_masked_and_intake_by_ref():
    c = TestClient(app)
    r = c.get("/api/v1/nis/directory", headers=H)
    assert r.status_code == 200
    rows = r.json()["patients"]
    assert len(rows) >= 3 and all(x["rc_masked"].endswith("/****") for x in rows)
    assert "family" not in rows[0] and "rc" not in rows[0]
    got = c.post("/api/v1/patients", json={"ref": rows[0]["ref"]}, headers=H)
    assert got.status_code == 200 and got.json()["patient_id"].startswith("S")
    assert c.post("/api/v1/patients", json={"ref": 999}, headers=H).status_code == 404
