# ruff: noqa: E501
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
T = "demo-S011"


def test_values_for_patient():
    v = client.get(f"/api/v1/patient-app/{T}/values", headers=AUTH).json()
    assert v["patient_display"].startswith("S011")
    assert v["nights"] and {"date", "usage_h", "ahi", "leak_p95_l_min"} <= set(v["nights"][0])
    assert v["targets"]["usage_h"] == 4 and v["targets"]["ahi_max"] == 10.0
    assert client.get("/api/v1/patient-app/nope/values", headers=AUTH).status_code == 404


def test_request_components_and_nurse_handles_it():
    comps = client.get(f"/api/v1/patient-app/{T}/components", headers=AUTH).json()
    assert {c["code"] for c in comps["components"]} == {"maska", "filtry", "hadice", "zvlhcovac"}
    assert client.post(f"/api/v1/patient-app/{T}/component-requests", headers=AUTH,
                       json={"components": ["kolo"]}).status_code == 422
    assert client.post(f"/api/v1/patient-app/{T}/component-requests", headers=AUTH,
                       json={"components": []}).status_code == 422
    r = client.post(f"/api/v1/patient-app/{T}/component-requests", headers=AUTH,
                    json={"components": ["maska", "filtry", "maska"], "note": "maska praská"}).json()
    assert r["components"] == ["filtry", "maska"] and r["status"] == "open" and r["status_label"] == "odesláno sestře"

    open_ = client.get("/api/v1/component-requests", headers=AUTH).json()
    mine = next(x for x in open_ if x["id"] == r["id"])
    assert mine["patient_id"] == "S011" and set(mine["entitled"]) == {"filtry", "maska"}

    assert client.post(f"/api/v1/component-requests/{r['id']}/status", headers=AUTH,
                       json={"status": "ready"}).json()["status_label"] == "připraveno k vyzvednutí"
    reqs = client.get(f"/api/v1/patient-app/{T}/components", headers=AUTH).json()["requests"]
    assert reqs[0]["id"] == r["id"] and reqs[0]["status"] == "ready"
    client.post(f"/api/v1/component-requests/{r['id']}/status", headers=AUTH, json={"status": "done"})
    assert all(x["id"] != r["id"] for x in client.get("/api/v1/component-requests", headers=AUTH).json())
    assert client.post("/api/v1/component-requests/999999/status", headers=AUTH,
                       json={"status": "done"}).status_code == 404


def test_nia_login_simulated():
    r = client.post("/api/v1/patient-app/nia/login", headers=AUTH, json={"means": "mobilni-klic", "rc": "545301/4170"})
    assert r.status_code == 200 and r.json()["patient_display"].startswith("S001")
    tok = r.json()["token"]
    assert client.get(f"/api/v1/patient-app/{tok}/summary", headers=AUTH).status_code == 200
    again = client.post("/api/v1/patient-app/nia/login", headers=AUTH, json={"means": "bankid", "rc": "5453014170"})
    assert again.json()["token"] == tok  # stejný odkaz jako z QR kódu
    assert client.post("/api/v1/patient-app/nia/login", headers=AUTH,
                       json={"means": "bankid", "rc": "6208011110"}).status_code == 404
    assert client.post("/api/v1/patient-app/nia/login", headers=AUTH,
                       json={"means": "nic", "rc": "5453014170"}).status_code == 422


def test_diary_and_alert_context():
    from app.services import datastore
    from app.services.patient_view import PatientView
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    pid = next(p for p in sorted(data) if any(a["code"] == "non_use" for a in PatientView(data[p], today).alerts()))
    tok = client.get(f"/api/v1/patients/{pid}/app", headers=AUTH).json()["token"]
    start = (today - __import__("datetime").timedelta(days=3)).isoformat()
    e = client.post(f"/api/v1/patient-app/{tok}/diary", headers=AUTH,
                    json={"kind": "maska", "date_from": start, "note": "tlačí"}).json()
    assert e["label"] == "potíže s maskou" and e["note"] == "tlačí"
    assert client.get(f"/api/v1/patients/{pid}/diary", headers=AUTH).json()[0]["id"] == e["id"]
    alert = next(a for a in client.get("/api/v1/alerts", headers=AUTH).json()
                 if a["patient_id"] == pid and a["code"] == "non_use")
    assert "pacient v deníku: potíže s maskou" in alert["text"]  # maska varování jen doplní (nemoc ho potlačí)
    assert client.post(f"/api/v1/patient-app/{tok}/diary", headers=AUTH,
                       json={"kind": "maska", "date_from": start, "date_to": "2000-01-01"}).status_code == 422
    assert client.delete(f"/api/v1/patient-app/{tok}/diary/{e['id']}", headers=AUTH).json() == {"deleted": True}
    assert client.get(f"/api/v1/patient-app/{tok}/diary", headers=AUTH).json() == []


def test_aids_ready_and_rejected_notify_patient():
    """#69: „Připraveno“ a „Nelze vyřídit“ → upozornění v aplikaci + SMS, důvod je povinný, SMS jen jednou."""
    rid = client.post("/api/v1/patient-app/demo-S013/component-requests", headers=AUTH,
                      json={"components": ["filtry", "hadice"]}).json()["id"]
    assert client.post(f"/api/v1/component-requests/{rid}/status", headers=AUTH, json={"status": "rejected"}).status_code == 422
    ready = client.post(f"/api/v1/component-requests/{rid}/status", headers=AUTH, json={"status": "ready"}).json()
    assert ready["sms"] in ("delivered", "no_contact")
    notes = client.get("/api/v1/patient-app/demo-S013/notifications", headers=AUTH).json()
    n = next(x for x in notes if x["kind"] == "aids")
    assert "filtry, hadice" in n["text"] and n["title"] == "Pomůcky jsou připravené"
    again = client.post(f"/api/v1/component-requests/{rid}/status", headers=AUTH, json={"status": "ready"}).json()
    assert again["sms"] == "already_sent"
    rej = client.post(f"/api/v1/component-requests/{rid}/status", headers=AUTH,
                      json={"status": "rejected", "reason": "Nelze objednat, výrobce ukončil dodávky."}).json()
    assert rej["status"] == "rejected"
    texts = [x["text"] for x in client.get("/api/v1/patient-app/demo-S013/notifications", headers=AUTH).json() if x["kind"] == "aids"]
    assert any("Důvod: Nelze objednat" in t for t in texts)
    quiet = client.post(f"/api/v1/component-requests/{rid}/status", headers=AUTH, json={"status": "done", "notify_sms": False}).json()
    assert quiet["sms"] == "not_needed"
