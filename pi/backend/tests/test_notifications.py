from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_dispatch_non_use_sms_once_per_day():
    r = client.post("/api/v1/notifications/dispatch", headers=AUTH).json()
    pids = {n["patient_id"] for n in r["notifications"]}
    assert {"S011", "S012", "S013", "S014", "S015"} <= pids and r["sent"] == len(pids)
    s011 = next(n for n in r["notifications"] if n["patient_id"] == "S011")
    assert s011["communication_id"].startswith("S011-notif-") and "méně než 4 hodiny" in s011["text"]
    inbox = client.get("/api/v1/sim/sms-sim/inbox", headers=AUTH).json()
    assert any(d["patient_id"] == "S011" and d["payload"].startswith("SMS → S011 ·") for d in inbox)
    again = client.post("/api/v1/notifications/dispatch", headers=AUTH).json()
    assert again["sent"] == 0 and "S011" in again["skipped_already_today"]  # idempotentní


def test_app_shows_notification_for_s011():
    n = client.get("/api/v1/patient-app/demo-S011/notifications", headers=AUTH).json()
    assert any(x["kind"] == "non_use" for x in n)
