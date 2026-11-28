"""Zprávy pacient ↔ personál (docs/28 §F2)."""

import io

from fastapi.testclient import TestClient

from app.main import app

H = {"Authorization": "Bearer test-token"}
c = TestClient(app, headers=H)
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64


def _token(pid: str = "S010") -> str:
    return c.get(f"/api/v1/patients/{pid}/app").json()["token"]


def test_thread_flow():
    tok = _token()
    r = c.post(f"/api/v1/patient-app/{tok}/threads", json={"topic": "maska", "text": "Maska mi v noci uniká."})
    assert r.status_code == 200, r.text
    t = r.json()
    assert t["status"] == "open" and t["topic_label"] == "Maska a pomůcky" and len(t["messages"]) == 1
    tid = t["id"]
    # personál vidí vlákno jako nepřečtené
    lst = c.get("/api/v1/threads").json()
    mine = next(x for x in lst if x["id"] == tid)
    assert mine["unread"] == 1 and mine["patient_id"] == "S010"
    assert c.get("/api/v1/threads/unread-count").json()["open"] >= 1
    # odpověď sestry → pacient má upozornění
    r = c.post(f"/api/v1/threads/{tid}/messages", json={"text": "Zkuste menší masku.",
                                                       "author_label": "Sestra"})
    assert r.json()["status"] == "answered"
    notif = c.get(f"/api/v1/patient-app/{tok}/notifications").json()
    assert any(n["kind"] == "message" and n["thread_id"] == tid for n in notif)
    # pacient si přečte → upozornění zmizí
    r = c.get(f"/api/v1/patient-app/{tok}/threads/{tid}").json()
    assert r["messages"][-1]["author_label"] == "Sestra" and r["messages"][-1]["read_at"]
    notif = c.get(f"/api/v1/patient-app/{tok}/notifications").json()
    assert not any(n["kind"] == "message" and n.get("thread_id") == tid for n in notif)
    # uzavřené vlákno nejde doplnit
    c.post(f"/api/v1/threads/{tid}/close")
    assert c.post(f"/api/v1/patient-app/{tok}/threads/{tid}/messages", json={"text": "ještě"}).status_code == 409


def test_foreign_thread_404_and_validation():
    t = c.post(f"/api/v1/patient-app/{_token('S010')}/threads", json={"topic": "jine", "text": "dotaz"}).json()
    other = _token("S011")
    assert c.get(f"/api/v1/patient-app/{other}/threads/{t['id']}").status_code == 404
    assert c.post(f"/api/v1/patient-app/{other}/threads", json={"topic": "jine", "text": ""}).status_code == 422
    assert c.post(f"/api/v1/patient-app/{other}/threads", json={"topic": "xxx", "text": "a"}).status_code == 422


def test_image_upload():
    tok = _token()
    t = c.post(f"/api/v1/patient-app/{tok}/threads", json={"topic": "maska", "text": "fotka otlaku"}).json()
    r = c.post(f"/api/v1/patient-app/{tok}/threads/{t['id']}/image",
               files={"file": ("a.png", io.BytesIO(PNG), "image/png")})
    assert r.status_code == 200, r.text
    url = r.json()["messages"][-1]["image_url"]
    assert url and c.get(url).status_code == 200
    bad = c.post(f"/api/v1/patient-app/{tok}/threads/{t['id']}/image",
                 files={"file": ("a.png", io.BytesIO(b"GIF89a....."), "image/png")})
    assert bad.status_code == 415


def test_rate_limit(monkeypatch):
    from app.routers import messages
    monkeypatch.setattr(messages, "MAX_THREADS_PER_DAY", 0)
    r = c.post(f"/api/v1/patient-app/{_token()}/threads", json={"topic": "jine", "text": "a"})
    assert r.status_code == 429
