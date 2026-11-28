from fastapi.testclient import TestClient

from app import store
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def test_catalog_seed_create_and_image():
    cat = client.get("/api/v1/products", headers=AUTH).json()
    assert {p["category"] for p in cat} >= {"maska", "filtry", "hadice", "zvlhcovac"}
    p = client.post("/api/v1/products", headers=AUTH,
                    json={"category": "maska", "name": "Testovací maska", "sizes": ["S", "M"]}).json()
    assert p["id"].startswith("maska-testovaci-maska-") and p["image_url"] is None
    up = client.post(f"/api/v1/products/{p['id']}/image", headers=AUTH, files={"file": ("m.png", PNG, "image/png")})
    assert up.status_code == 200 and up.json()["image_url"]
    img = client.get(f"/api/v1/products/{p['id']}/image", headers=AUTH)
    assert img.status_code == 200 and img.headers["content-type"] == "image/png" and img.content == PNG
    bad = client.post(f"/api/v1/products/{p['id']}/image", headers=AUTH,
                      files={"file": ("x.png", b"<svg onload=alert(1)>", "image/png")})
    assert bad.status_code == 415  # typ podle obsahu, ne podle přípony
    assert client.post("/api/v1/products/nope/image", headers=AUTH,
                       files={"file": ("m.png", PNG, "image/png")}).status_code == 404


def test_prescribe_marks_request_ready_and_entitlement():
    req = client.post("/api/v1/patient-app/demo-S011/component-requests", headers=AUTH,
                      json={"components": ["maska"]}).json()
    assert client.post("/api/v1/patients/S011/prescriptions", headers=AUTH,
                       json={"items": [{"product_id": "maska-nosni-m"}]}).status_code == 422  # velikost chybí
    body = {"items": [{"product_id": "maska-nosni-m", "size": "M"}, {"product_id": "filtry-standard", "qty": 2}],
            "note": "praská", "request_id": req["id"]}
    # kontrola smysluplnosti (docs/25): bez „Beru na vědomí“ u výstrah se nepředepíše
    blocked = client.post("/api/v1/patients/S011/prescriptions", headers=AUTH, json=body)
    assert blocked.status_code == 409
    keys = [w["key"] for w in blocked.json()["detail"]["warnings"]]
    assert "not_entitled:maska" in keys and "qty_over_limit:filtry" in keys
    r = client.post("/api/v1/patients/S011/prescriptions", headers=AUTH, json={**body, "acknowledged": keys}).json()
    assert r["epoukaz"]["status"] == "sent" and r["epoukaz"]["external_id"].startswith("SIM")
    assert [i["name"] for i in r["items"]] == ["Nosní maska", "Filtry do přístroje, 6 ks"]
    assert all("entitled" in i for i in r["items"])
    assert next(x for x in store.list_component_requests("S011") if x["id"] == req["id"])["status"] == "ready"
    lst = client.get("/api/v1/patients/S011/prescriptions", headers=AUTH).json()
    assert lst["prescriptions"][0]["id"] == r["id"] and "maska" in lst["entitlements"]
    assert client.post("/api/v1/patients/S999/prescriptions", headers=AUTH,
                       json={"items": [{"product_id": "filtry-standard"}]}).status_code == 404
