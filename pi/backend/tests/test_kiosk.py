import json
from pathlib import Path

from fastapi.testclient import TestClient

from app import store
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ANS = {f"ess-{i}": 1 for i in range(1, 9)}
ROOT = Path(__file__).resolve().parents[3]


def test_session_single_use_and_questionnaire():
    r = client.post("/api/v1/kiosk/sessions", headers=AUTH, json={"patient_id": "S001"}).json()
    assert r["url"] == f"/dotaznik/{r['token']}" and r["patient_display"].startswith("S001 · žena")
    g = client.get(f"/api/v1/kiosk/sessions/{r['token']}", headers=AUTH).json()
    assert g["questionnaire"]["id"] == "ess-cz" and len(g["questionnaire"]["item"]) == 9
    # neplatné odpovědi token nespotřebují
    assert client.post(f"/api/v1/kiosk/sessions/{r['token']}/submit", headers=AUTH,
                       json={"answers": {"ess-1": 1}}).status_code == 422
    ok = client.post(f"/api/v1/kiosk/sessions/{r['token']}/submit", headers=AUTH,
                     json={"answers": ANS, "height_cm": 158, "weight_kg": 72, "neck_cm": 34})
    assert ok.status_code == 200 and ok.json()["ess_total"] == 8
    assert any(i.startswith("Observation/S001-neck-") for i in ok.json()["fhir_ids"])
    again = client.post(f"/api/v1/kiosk/sessions/{r['token']}/submit", headers=AUTH, json={"answers": ANS})
    assert again.status_code == 410


def test_expired_and_unknown_and_demo():
    store.create_kiosk_session("old", "S001", "2020-01-01T00:00:00+00:00")
    assert client.get("/api/v1/kiosk/sessions/old", headers=AUTH).status_code == 410
    assert client.get("/api/v1/kiosk/sessions/nope", headers=AUTH).status_code == 404
    for _ in range(2):  # demo token platí opakovaně (porota)
        assert client.post("/api/v1/kiosk/sessions/demo/submit", headers=AUTH, json={"answers": ANS}).status_code == 200


def test_embedded_questionnaire_matches_shared():
    a = json.loads((ROOT / "shared/fhir/Questionnaire-ess-cz.json").read_text("utf-8"))
    b = json.loads((ROOT / "pi/backend/app/fhir/questionnaire_ess_cz.json").read_text("utf-8"))
    assert a == b, "shared/fhir a backend kopie Questionnaire se rozešly"


def test_patient_app_summary_s011():
    s = client.get("/api/v1/patient-app/demo-S011/summary", headers=AUTH).json()
    want = json.loads((ROOT / "shared/contracts/examples/patient-app-summary-S011.json").read_text("utf-8"))
    assert s["last_night"] == want["last_night"] and s["adherence_30d"] == want["adherence_30d"]
    assert any(n["kind"] == "non_use" for n in s["notifications"])
    t = client.post("/api/v1/patient-app/tokens", headers=AUTH, json={"patient_id": "S002"}).json()
    app_sum = client.get(f"/api/v1/patient-app/{t['token']}/summary", headers=AUTH).json()
    assert app_sum["patient_display"].startswith("S002")
    assert client.get("/api/v1/patient-app/xyz/summary", headers=AUTH).status_code == 404


def test_submissions_feed_and_device_label():
    body = {"patient_id": "S002", "device": "Ambulance 2"}
    r = client.post("/api/v1/kiosk/sessions", headers=AUTH, json=body).json()
    client.post(f"/api/v1/kiosk/sessions/{r['token']}/submit", headers=AUTH,
                json={"answers": ANS, "height_cm": 170, "weight_kg": 80})
    feed = client.get("/api/v1/kiosk/submissions?limit=5", headers=AUTH).json()
    assert feed[0]["patient_id"] == "S002" and feed[0]["device"] == "Ambulance 2" and feed[0]["ess_total"] == 8
    assert feed[0]["patient_display"].startswith("S002")


def test_patient_app_ess_session_belongs_to_app_patient():
    t = client.post("/api/v1/patient-app/tokens", headers=AUTH, json={"patient_id": "S002"}).json()
    s = client.post(f"/api/v1/patient-app/{t['token']}/ess-session", headers=AUTH).json()
    assert s["url"] == f"/dotaznik/{s['token']}" and s["expires_at"]
    assert client.get(f"/api/v1/kiosk/sessions/{s['token']}", headers=AUTH).json()["patient_display"].startswith("S002")
    client.post(f"/api/v1/kiosk/sessions/{s['token']}/submit", headers=AUTH, json={"answers": ANS})
    feed = client.get("/api/v1/kiosk/submissions?limit=1", headers=AUTH).json()
    assert feed[0]["patient_id"] == "S002" and feed[0]["device"] == "Aplikace pacienta"
    demo = client.post("/api/v1/patient-app/demo-S011/ess-session", headers=AUTH).json()
    demo_view = client.get(f"/api/v1/kiosk/sessions/{demo['token']}", headers=AUTH).json()
    assert demo_view["patient_display"].startswith("S011")
    assert client.post("/api/v1/patient-app/xyz/ess-session", headers=AUTH).status_code == 404


def test_missing_data_asked_and_filled_from_tablet():
    from app import store as st
    st.delete_contact("S002")
    st.set_attr("S002", "driving", None)
    r = client.post("/api/v1/kiosk/sessions", headers=AUTH, json={"patient_id": "S002"}).json()
    miss = client.get(f"/api/v1/kiosk/sessions/{r['token']}", headers=AUTH).json()["missing"]
    assert "phone" in miss and "driving" in miss
    bad = client.post(f"/api/v1/kiosk/sessions/{r['token']}/submit", headers=AUTH,
                      json={"answers": ANS, "phone": "12ab", "sms_consent": True})
    assert bad.status_code == 422  # neplatný telefon token nespotřebuje
    ok = client.post(f"/api/v1/kiosk/sessions/{r['token']}/submit", headers=AUTH,
                     json={"answers": ANS, "phone": "777 123 456", "sms_consent": True, "driving": "professional"})
    assert ok.status_code == 200
    assert st.get_contact("S002")["phone"] == "+420777123456" and st.get_attr("S002", "driving") == "professional"
    # souhlas pacienta se zapíše i jako FHIR Consent (bez FHIR serveru do outboxu), telefon v něm není
    sent = [r for row in st.pending_outbox(200) for r in (row["payload"] if isinstance(row["payload"], list) else [])
            if r.get("resourceType") == "Consent" and r["patient"]["reference"] == "Patient/S002"]
    assert sent and sent[-1]["status"] == "active" and sent[-1]["provision"]["type"] == "permit"
    assert "777" not in str(sent[-1])
    r2 = client.post("/api/v1/kiosk/sessions", headers=AUTH, json={"patient_id": "S002"}).json()
    miss2 = client.get(f"/api/v1/kiosk/sessions/{r2['token']}", headers=AUTH).json()["missing"]
    assert "phone" not in miss2 and "driving" not in miss2


def test_phone_without_consent_is_not_stored():
    from app import store as st
    st.delete_contact("S001")
    r = client.post("/api/v1/kiosk/sessions", headers=AUTH, json={"patient_id": "S001"}).json()
    client.post(f"/api/v1/kiosk/sessions/{r['token']}/submit", headers=AUTH,
                json={"answers": ANS, "phone": "+420777000111", "sms_consent": False})
    assert st.get_contact("S001") is None
