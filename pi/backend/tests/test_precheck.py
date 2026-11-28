"""Předkontrolní mikro-dotazník (#52): výzva 48 h před kontrolou, odpovědi, výběr komponent, zpráva z kontroly."""

from datetime import timedelta

from fastapi.testclient import TestClient

from app import store
from app.config import get_settings
from app.main import app
from app.services.patient_view import PatientView

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ANS = {f"ess-{i}": 1 for i in range(1, 9)}
URL = "/api/v1/patient-app/demo-S002/precheck"


def test_get_precheck_lists_questionnaire_problems_and_entitled_components():
    j = client.get(URL, headers=AUTH).json()
    assert j["due"] is True and len(j["questionnaire"]["item"]) == 9
    assert {p["code"] for p in j["problems"]} >= {"maska", "unik", "sucho"}
    comp = {c["code"]: c for c in j["components"]}
    assert set(comp) == {"maska", "filtry", "hadice", "zvlhcovac"} and comp["filtry"]["entitled_now"] is True


def test_submit_validates_and_rejects_components_without_entitlement():
    bad = client.post(URL, headers=AUTH, json={"answers": {"ess-1": 1}})
    assert bad.status_code == 422  # neúplný dotazník
    assert client.post(URL, headers=AUTH, json={"answers": ANS, "problems": ["xx"]}).status_code == 422
    body = {"answers": ANS, "components": ["maska"]}
    r = client.post("/api/v1/patient-app/demo-S011/precheck", headers=AUTH, json=body)
    assert r.status_code == 422 and "not_entitled" in r.text  # S011 nárok nemá


def test_not_due_for_real_token_far_from_visit():
    tok = client.post("/api/v1/patient-app/tokens", headers=AUTH, json={"patient_id": "S001"}).json()["token"]
    g = client.get(f"/api/v1/patient-app/{tok}/precheck", headers=AUTH).json()
    assert g["due"] is False and g["days_to_visit"] > 7
    assert client.post(f"/api/v1/patient-app/{tok}/precheck", headers=AUTH, json={"answers": ANS}).status_code == 409


def test_submit_feeds_report_and_overview():
    body = {"answers": ANS, "problems": ["sucho"], "components": ["filtry", "zvlhcovac"], "note": "Maska občas sjíždí."}
    r = client.post(URL, headers=AUTH, json=body)
    assert r.status_code == 200 and r.json()["ess_total"] == 8 and r.json()["components"] == ["filtry", "zvlhcovac"]
    assert client.get(URL, headers=AUTH).json()["already_submitted"] is True
    feed = client.get("/api/v1/kiosk/submissions?limit=3", headers=AUTH).json()
    assert feed[0]["patient_id"] == "S002" and feed[0]["device"] == "Před kontrolou (aplikace)"
    new = {"patient_id": "S002", "template": "ambulantni-kontrola-pap"}
    rep = client.post("/api/v1/reports", headers=AUTH, json=new).json()
    pre = next(s for s in rep["sections"] if s["key"] == "predkontrola")
    assert "sucho v ústech" in pre["text"] and "Maska občas sjíždí." in pre["text"]
    doporuceni = next(s for s in rep["sections"] if s["key"] == "doporuceni")["text"]
    assert "Pacient si přeje a má nárok na komponenty: filtry, zvlhčovač" in doporuceni
    assert "maska," not in doporuceni and "hadice" not in doporuceni  # jen vybrané


def test_notification_in_app_and_sms_two_days_before_visit(monkeypatch):
    monkeypatch.setattr(PatientView, "next_visit", lambda self: (self.today + timedelta(days=1)).isoformat())
    n = client.get("/api/v1/patient-app/demo-S011/notifications", headers=AUTH).json()
    q = [x for x in n if x["kind"] == "questionnaire"]
    assert q and "zítra" in q[0]["text"]
    s = get_settings()
    monkeypatch.setattr(s, "public_base_url", "https://somnoflow.example")
    first = client.post("/api/v1/notifications/dispatch", headers=AUTH).json()
    sms = first["precheck_sms"]
    assert sms
    assert all("/aplikace/" in x["text"] and x["text"].endswith("/pred-kontrolou") for x in sms)
    assert store.notification_sent(sms[0]["patient_id"], "precheck", sms[0]["visit"])
    again = client.post("/api/v1/notifications/dispatch", headers=AUTH).json()
    assert again["precheck_sms"] == []  # jednou za kontrolu
