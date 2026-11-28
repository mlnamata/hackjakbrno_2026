from fastapi.testclient import TestClient

from app.main import app
from app.routers.accounts import check_password, hash_password

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_hash_is_salted_and_verifies():
    a, b = hash_password("tajne-heslo"), hash_password("tajne-heslo")
    assert a != b and a.startswith("scrypt$")
    assert check_password("tajne-heslo", a) and not check_password("jine", a) and not check_password("x", "rozbite")


def test_account_lifecycle():
    body = {"username": "novakova", "label": "Sestra Nováková", "role": "nurse", "password": "Heslo1234"}
    r = client.post("/api/v1/accounts", headers=AUTH, json=body)
    assert r.status_code == 200 and "pw_hash" not in r.json() and "password" not in r.json()
    assert client.post("/api/v1/accounts", headers=AUTH, json=body).status_code == 409
    assert client.post("/api/v1/accounts", headers=AUTH, json={**body, "username": "Bad Name"}).status_code == 422
    short = {**body, "username": "x2", "password": "kratke"}
    assert client.post("/api/v1/accounts", headers=AUTH, json=short).status_code == 422

    v = client.post("/api/v1/accounts/verify", headers=AUTH, json={"username": "Novakova", "password": "Heslo1234"})
    assert v.status_code == 200 and v.json()["role"] == "nurse"
    assert client.post("/api/v1/accounts/verify", headers=AUTH,
                       json={"username": "novakova", "password": "spatne"}).status_code == 401

    u = client.put("/api/v1/accounts/novakova", headers=AUTH, json={"role": "doctor", "label": "MUDr. Nováková",
                                                                     "password": "NoveHeslo99"}).json()
    assert u["role"] == "doctor" and u["label"] == "MUDr. Nováková"
    assert client.post("/api/v1/accounts/verify", headers=AUTH,
                       json={"username": "novakova", "password": "NoveHeslo99"}).status_code == 200

    client.put("/api/v1/accounts/novakova", headers=AUTH, json={"active": False})
    assert client.post("/api/v1/accounts/verify", headers=AUTH,
                       json={"username": "novakova", "password": "NoveHeslo99"}).status_code == 401  # deaktivovaný
    assert any(a["username"] == "novakova" and not a["active"]
               for a in client.get("/api/v1/accounts", headers=AUTH).json())
    assert client.delete("/api/v1/accounts/novakova", headers=AUTH).json() == {"deleted": "novakova"}
    assert client.put("/api/v1/accounts/novakova", headers=AUTH, json={"active": True}).status_code == 404
