from fastapi.testclient import TestClient

from app.main import app
from app.routers import questionnaires as tq

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ANS = {f"ess-{i}": 1 for i in range(1, 9)}
URL = "/api/v1/questionnaires"


def test_presets_keep_original_and_are_read_only():
    rows = client.get(URL, headers=AUTH).json()
    first = rows[0]
    assert first["id"] == "vstupni" and first["builtin"] and first["ess"] and first["body"] and first["questions"] == []
    assert {"kontrola-pap", "uvodni-anamneza", "jen-ess"} <= {r["id"] for r in rows}
    assert client.put(f"{URL}/vstupni", headers=AUTH, json={"name": "x"}).status_code == 409
    assert client.delete(f"{URL}/vstupni", headers=AUTH).status_code == 409
    assert client.get(f"{URL}/ess", headers=AUTH).json()["id"] == "vstupni"  # starý název relace


def test_crud_and_validation():
    bad = client.post(URL, headers=AUTH, json={"name": "Nic", "ess": False, "questions": []})
    assert bad.status_code == 422
    one_opt = {"name": "X", "questions": [{"text": "Barva?", "type": "choice", "options": ["modrá"]}]}
    assert client.post(URL, headers=AUTH, json=one_opt).status_code == 422
    body = {"name": "  Kontrola   NIV ", "ess": False, "body": True, "questions": [
        {"text": "Spíte s maskou?", "type": "yesno", "required": True},
        {"text": "Kolik hodin?", "type": "number"},
        {"text": "Maska", "type": "choice", "options": ["nosní", "obličejová", ""]},
    ]}
    t = client.post(URL, headers={**AUTH, "x-staff-label": "Sestra%20Jana"}, json=body).json()
    assert t["name"] == "Kontrola NIV" and t["updated_by"] == "Sestra Jana" and not t["builtin"]
    assert [q["linkId"] for q in t["questions"]] == ["q1", "q2", "q3"]
    assert t["questions"][2]["options"] == ["nosní", "obličejová"]
    assert any(r["id"] == t["id"] for r in client.get(URL, headers=AUTH).json())
    body["questions"].pop(1)
    u = client.put(f"{URL}/{t['id']}", headers=AUTH, json=body).json()
    assert len(u["questions"]) == 2 and u["created_at"] == t["created_at"]
    assert client.delete(f"{URL}/{t['id']}", headers=AUTH).json() == {"deleted": True}
    assert client.get(f"{URL}/{t['id']}", headers=AUTH).status_code == 404


def test_check_answers_types():
    t = tq.get_template("kontrola-pap")
    assert tq.check_answers(t, {"pap-1": True, "pap-2": 6.5, "pap-3": "občas", "pap-7": "  ok "}) == \
        {"pap-1": True, "pap-2": 6.5, "pap-3": "občas", "pap-7": "ok"}
    for wrong in ({"pap-1": "ano"}, {"pap-1": True, "pap-3": "denně"}, {"pap-1": True, "nope": 1}, {}):
        try:
            tq.check_answers(t, wrong)
            raise AssertionError(wrong)
        except Exception as e:  # noqa: BLE001
            assert getattr(e, "status_code", None) == 422, wrong
    scale = tq.get_template("uvodni-anamneza")
    assert tq.check_answers(scale, {"an-7": 10}) == {"an-7": 10}
    for v in (11, True, 2.5):
        try:
            tq.check_answers(scale, {"an-7": v})
            raise AssertionError(v)
        except Exception as e:  # noqa: BLE001
            assert getattr(e, "status_code", None) == 422


def test_kiosk_session_with_variant_and_without_ess():
    t = client.post(URL, headers=AUTH, json={"name": "Jen otázky", "ess": False, "questions": [
        {"text": "Chrápete?", "type": "yesno", "required": True}, {"text": "Poznámka", "type": "text"}]}).json()
    assert client.post("/api/v1/kiosk/sessions", headers=AUTH,
                       json={"patient_id": "S001", "questionnaire": "neexistuje"}).status_code == 422
    s = client.post("/api/v1/kiosk/sessions", headers=AUTH,
                    json={"patient_id": "S001", "questionnaire": t["id"]}).json()
    g = client.get(f"/api/v1/kiosk/sessions/{s['token']}", headers=AUTH).json()
    assert g["template"]["id"] == t["id"] and not g["template"]["ess"]
    sub = f"/api/v1/kiosk/sessions/{s['token']}/submit"
    assert client.post(sub, headers=AUTH, json={"custom": {}}).status_code == 422  # povinná otázka, token zůstává
    r = client.post(sub, headers=AUTH, json={"custom": {"q1": True, "q2": "dobrý"}, "height_cm": 170, "weight_kg": 80})
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["ess_total"] is None and b["questionnaire"] == "Jen otázky" and b["bmi"] == 27.7
    ids = b["fhir_ids"]
    assert any(i.startswith("QuestionnaireResponse/S001-tq-") for i in ids)
    assert not any("-ess-" in i or "esstotal" in i for i in ids)
    feed = client.get("/api/v1/kiosk/submissions", headers=AUTH).json()
    assert feed[0]["title"] == "Jen otázky" and feed[0]["ess_total"] is None


def test_default_session_unchanged_and_response_resource():
    s = client.post("/api/v1/kiosk/sessions", headers=AUTH, json={"patient_id": "S001"}).json()
    g = client.get(f"/api/v1/kiosk/sessions/{s['token']}", headers=AUTH).json()
    assert g["template"]["id"] == "vstupni"
    r = client.post(f"/api/v1/kiosk/sessions/{s['token']}/submit", headers=AUTH, json={"answers": ANS}).json()
    assert r["ess_total"] == 8 and r["interpretation"]["label"]
    t = tq.get_template("kontrola-pap")
    qr = tq.response_resource(t, "S001", {"pap-1": False, "pap-2": 6.5}, "1", "2026-11-28T10:00:00+00:00")
    assert tq.is_tablet_response(qr) and [tq.answer_text(i) for i in qr["item"]] == ["ne", "6,5"]
