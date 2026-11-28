from datetime import date, timedelta

import httpx
from fastapi.testclient import TestClient

from app import store
from app.config import get_settings
from app.domain.alerts import Night
from app.domain.escalation import nights_cs, non_use_streak, stages
from app.main import app
from app.services import sms

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
TODAY = date(2026, 11, 27)


# --- doména: série nocí a kroky eskalace

def _nights(usage: list[float | None]) -> dict[date, Night]:
    """usage[0] = včerejšek, usage[1] = předevčírem, ..."""
    return {TODAY - timedelta(days=i + 1): Night(TODAY - timedelta(days=i + 1), u) for i, u in enumerate(usage)}


def test_streak_counts_back_from_yesterday():
    issued = date(2026, 10, 1)
    assert non_use_streak(_nights([1.0, 0.0, 3.9, 6.0, 7.0]), TODAY, issued) == (3, TODAY - timedelta(days=3))
    assert non_use_streak(_nights([6.0, 0.0, 0.0]), TODAY, issued) == (0, None)       # včera použil → žádná série
    assert non_use_streak(_nights([4.0, 0.0]), TODAY, issued)[0] == 0                  # 4,0 h už je užití
    n, start = non_use_streak(_nights([None, None, None, None, None, 7.0]), TODAY, issued)  # chybějící data = nepoužil
    assert n == 5 and start == TODAY - timedelta(days=5)


def test_streak_stops_at_device_issue_and_needs_device():
    assert non_use_streak({}, TODAY, TODAY - timedelta(days=2)) == (2, TODAY - timedelta(days=2))
    assert non_use_streak({}, TODAY, None) == (0, None)


def test_czech_nights():
    assert [nights_cs(n) for n in (1, 3, 5, 19)] == ["1 noc", "3 noci", "5 nocí", "19 nocí"]


def test_stages_thresholds():
    assert stages(2, 3, 5) == [] and stages(3, 3, 5) == ["patient_sms"]
    assert stages(5, 3, 5) == ["patient_sms", "doctor_msg"]


# --- dispatch: SMS po 3 nocích, zpráva lékaři po 5, jednou za epizodu

def test_dispatch_sms_after_3_nights_and_doctor_after_5_once():
    r = client.post("/api/v1/notifications/dispatch", headers=AUTH).json()
    sms_to = {n["patient_id"] for n in r["notifications"]}
    assert {"S011", "S012", "S013", "S014", "S015", "S048"} <= sms_to and r["sent"] == len(sms_to)
    s011 = next(n for n in r["notifications"] if n["patient_id"] == "S011")
    assert s011["communication_id"].startswith("S011-notif-") and s011["streak"] >= 5
    assert "nocí po sobě nepoužil" in s011["text"]
    docs = {m["patient_id"] for m in r["doctor_messages"]}
    assert {"S011", "S069"} <= docs and "S048" not in docs  # S048 má 3 noci → jen SMS, lékaře ještě netrápíme
    inbox = client.get("/api/v1/sim/sms-sim/inbox?limit=200", headers=AUTH).json()
    assert any(d["patient_id"] == "S011" and d["payload"].startswith("SMS → S011 ·") for d in inbox)
    again = client.post("/api/v1/notifications/dispatch", headers=AUTH).json()
    assert again["sent"] == 0 and again["doctor_messages"] == []  # idempotentní: jednou za epizodu


def test_staff_messages_inbox_and_read():
    client.post("/api/v1/notifications/dispatch", headers=AUTH)
    msgs = client.get("/api/v1/staff/messages?unread=true", headers=AUTH).json()
    m = next(x for x in msgs if x["patient_id"] == "S011")
    assert m["kind"] == "non_use_escalation" and "nepoužívá" in m["text"]
    assert "SMS" in m["text"]
    assert not m["read"]
    assert client.post(f"/api/v1/staff/messages/{m['id']}/read", headers=AUTH).json()["read"] is True
    left = client.get("/api/v1/staff/messages?unread=true", headers=AUTH).json()
    assert all(x["id"] != m["id"] for x in left)


def test_new_episode_after_restart_gets_new_notifications():
    store.log_notification("S900", "patient_sms", "2026-10-01")
    assert store.notification_sent("S900", "patient_sms", "2026-10-01")
    assert not store.notification_sent("S900", "patient_sms", "2026-11-20")  # jiná epizoda = znovu


# --- souhlas a kontakt

def test_contact_requires_consent_and_valid_phone_and_masks():
    url = "/api/v1/patients/S002/contact"
    assert client.put(url, headers=AUTH, json={"phone": "+420700000000", "consent": False}).status_code == 422
    assert client.put(url, headers=AUTH, json={"phone": "700000000", "consent": True}).status_code == 422
    body = {"phone": "+420 777 123 456", "consent": True, "consent_by": "sestra"}
    ok = client.put(url, headers=AUTH, json=body).json()
    assert ok["has_contact"] and ok["phone_masked"] == "+420 *** *** 456" and "777123" not in str(ok)
    assert client.delete(url, headers=AUTH).json()["has_contact"] is False  # odvolání souhlasu maže telefon


# --- SMS brána (webhook)

class _Resp:
    def __init__(self, code=200):
        self.status_code = code

    def raise_for_status(self):
        if self.status_code >= 400:
            req = httpx.Request("POST", "http://x")
            raise httpx.HTTPStatusError("boom", request=req, response=httpx.Response(self.status_code))


def _webhook_settings(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "sms_provider", "webhook")
    monkeypatch.setattr(s, "sms_webhook_url", "https://sms.example/send")
    monkeypatch.setattr(s, "sms_webhook_token", "tok")
    return s


def test_webhook_skips_without_contact_and_sends_with_consent(monkeypatch):
    _webhook_settings(monkeypatch)
    calls = []
    def fake_post(url, json, headers, timeout):
        calls.append((url, json, headers))
        return _Resp()

    monkeypatch.setattr(sms.httpx, "post", fake_post)
    store.delete_contact("S777")
    r = sms.send_to_patient("S777", "S777 · test", "text", "ref")
    assert r.status == "no_contact" and not calls
    store.set_contact("S777", "+420601000111", "sestra")
    r = sms.send_to_patient("S777", "S777 · test", "text", "ref-1")
    assert r.ok and calls[0][1]["to"] == "+420601000111" and calls[0][2]["Authorization"] == "Bearer tok"
    assert calls[0][1]["reference"] == "ref-1"
    store.delete_contact("S777")


def test_webhook_failure_is_reported_not_logged_as_sent(monkeypatch):
    _webhook_settings(monkeypatch)
    store.set_contact("S778", "+420601000222")
    monkeypatch.setattr(sms.httpx, "post", lambda *a, **k: _Resp(502))
    r = sms.send_to_patient("S778", "S778", "text", "ref")
    assert r.status == "failed" and not r.ok
    store.delete_contact("S778")


def test_notification_config_has_no_secrets():
    c = client.get("/api/v1/notifications/config", headers=AUTH).json()
    assert c["patient_days"] == 3 and c["doctor_days"] == 5 and "token" not in str(c).lower()


def test_app_shows_notification_for_s011():
    n = client.get("/api/v1/patient-app/demo-S011/notifications", headers=AUTH).json()
    assert any(x["kind"] == "non_use" for x in n)


# --- SMS připomenutí blížící se kontroly

def test_visit_reminder_days_and_text():
    from app.routers.notifications import reminder_days, visit_reminder_text
    assert reminder_days("3,1") == [3, 1] and reminder_days("") == [] and reminder_days(" 7, 1,x") == [7, 1]
    t = visit_reminder_text("2026-11-30", 3, "+420 543 000 000")
    assert "za 3 dny, 30. 11. 2026" in t and "+420 543 000 000" in t
    tomorrow = visit_reminder_text("2026-11-28", 1, "")
    assert "zítra" in tomorrow and "tel." not in tomorrow


def test_dispatch_sends_visit_reminder_once():
    # S012 má v syntetických datech kontrolu 30. 11. 2026, tj. 3 dny po CLOCK_TODAY
    first = client.post("/api/v1/notifications/dispatch", headers=AUTH).json()
    sent = [r for r in first["visit_reminders"] if r["patient_id"] == "S012"]
    if sent:  # při opakovaném běhu testů v jednom procesu už mohla odejít dřív
        assert sent[0]["days_before"] == 3 and sent[0]["status"] == "delivered"
    assert store.notification_sent("S012", "visit_reminder_3", "2026-11-30")
    again = client.post("/api/v1/notifications/dispatch", headers=AUTH).json()
    assert not [r for r in again["visit_reminders"] if r["patient_id"] == "S012"]
    assert client.get("/api/v1/notifications/config", headers=AUTH).json()["visit_reminder_days"] == [3, 1]
