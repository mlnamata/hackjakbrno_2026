"""E-mailová upozornění s double opt-in (docs/28 §F3)."""

import re

from fastapi.testclient import TestClient

from app import store
from app.main import app
from app.services import email as mail

c = TestClient(app, headers={"Authorization": "Bearer test-token"})


def _token(pid: str) -> str:
    return c.get(f"/api/v1/patients/{pid}/app").json()["token"]


def _last_link(kind: str) -> str:
    body = store.list_deliveries(mail.LOG, 5)[0]["payload"]
    return re.search(rf"/pacient/email/{kind}\?k=([\w-]+)", body).group(1)


def test_double_opt_in_and_unsubscribe():
    pid, tok = "S012", _token("S012")
    base = f"/api/v1/patient-app/{tok}/email"
    assert c.put(base, json={"email": "x@example.org", "consent": False}).status_code == 422
    assert c.put(base, json={"email": "nonsense", "consent": True}).status_code == 422
    r = c.put(base, json={"email": "Pacient@Example.org", "consent": True}).json()
    assert r["verification"] == "sent" and not r["verified"] and r["email"] == "pacient@example.org"
    assert mail.notify(pid, "message").reason == "not_verified"  # do ověření nic
    k = _last_link("overit")
    assert c.get("/api/v1/email/verify", params={"k": k}).json() == {"verified": True}
    assert c.get("/api/v1/email/verify", params={"k": k}).status_code == 404  # jednorázový
    assert c.get(base).json()["verified"]
    staff = c.get(f"/api/v1/patients/{pid}/email").json()
    assert staff["masked"] == "p***@example.org" and "email" not in staff

    assert mail.notify(pid, "message").status == "sent"
    body = store.list_deliveries(mail.LOG, 1)[0]["payload"]
    text = body.split("Otevřít aplikaci")[0]
    assert not re.search(r"\d|AHI|ESS|S012", text)  # bez zdravotních údajů a pseudonymu
    assert mail.notify(pid, "message").reason == "rate_limited"  # 12 h
    c.put(base, json={"email": "pacient@example.org", "consent": True, "prefs": {"aids": False}})
    assert mail.notify(pid, "aids").reason == "pref_off"
    assert c.get("/api/v1/email/unsubscribe", params={"k": _last_link("odhlasit")}).json() == {"unsubscribed": True}
    assert mail.notify(pid, "visit").reason == "unsubscribed"


def test_staff_reply_sends_email():
    pid, tok = "S013", _token("S013")
    c.put(f"/api/v1/patient-app/{tok}/email", json={"email": "s13@example.org", "consent": True})
    c.get("/api/v1/email/verify", params={"k": _last_link("overit")})
    t = c.post(f"/api/v1/patient-app/{tok}/threads", json={"topic": "termin", "text": "Můžu přijít dřív?"}).json()
    c.post(f"/api/v1/threads/{t['id']}/messages", json={"text": "Ano."})
    assert store.last_email_sent(pid, "message")
