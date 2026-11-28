from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def get(**params):
    r = client.get("/api/v1/patients/lookup", headers=AUTH, params=params)
    assert r.status_code == 200
    return r.json()


def test_lookup_returns_name_and_rc():
    hits = get(rc="545301/4170")
    assert [h["id"] for h in hits] == ["S001"]
    h = hits[0]
    assert h["display"].startswith("S001 · žena") and h["rc"] == "545301/4170" and h["birth_year"] == 1954
    assert h["name"] == "Alena Hrubá" and h["birth_date"] == "1954-03-01"  # personál vidí jméno i RČ


def test_lookup_by_name_without_diacritics_and_quick_search():
    assert "S001" in [h["id"] for h in get(family="hruba")]
    assert "S001" in [h["id"] for h in get(q="Hrubá")]
    assert [h["id"] for h in get(q="S001")] == ["S001"]
    assert [h["id"] for h in get(q="5453014170")] == ["S001"]
    assert [h["id"] for h in get(birth_date="1954-03-01", family="Hr")] == ["S001"]


def test_lookup_empty_criteria_and_no_match():
    everyone = get()
    assert len(everyone) >= 60 and all(h["id"].startswith("S") for h in everyone)  # bez kritérií všichni
    assert any(h["name"] == "Alena Hrubá" for h in everyone)
    assert get(family="Neexistujici") == []
    assert client.get("/api/v1/patients/S001", headers=AUTH).status_code == 200  # /lookup nepřekryl detail


def test_questionnaires_in_patient_folder():
    qs = client.get("/api/v1/patients/S011/questionnaires", headers=AUTH).json()
    ess_qs = [q for q in qs if q["kind"] == "ess"]
    assert len(ess_qs) >= 3 and qs == sorted(qs, key=lambda q: q["date"], reverse=True)
    q = ess_qs[-1]
    assert len(q["items"]) == 8 and q["items"][0]["text"] == "Četba vsedě"
    assert q["total"] == sum(i["value"] for i in q["items"]) and q["label"]
    assert client.get("/api/v1/patients/S999/questionnaires", headers=AUTH).status_code == 404


def test_patient_app_link_stable_and_rotate():
    a = client.get("/api/v1/patients/S002/app", headers=AUTH).json()
    assert a["url"] == f"/pacient/{a['token']}" and a["patient_id"] == "S002"
    assert client.get("/api/v1/patients/S002/app", headers=AUTH).json()["token"] == a["token"]  # stále stejný
    assert client.get(f"/api/v1/patient-app/{a['token']}/summary", headers=AUTH).status_code == 200
    b = client.post("/api/v1/patients/S002/app/rotate", headers=AUTH).json()
    assert b["token"] != a["token"]
    assert client.get(f"/api/v1/patient-app/{a['token']}/summary", headers=AUTH).status_code == 404  # starý neplatí
    assert client.get(f"/api/v1/patient-app/{b['token']}/summary", headers=AUTH).status_code == 200
    assert client.get("/api/v1/patients/S999/app", headers=AUTH).status_code == 404


def test_quick_search_combines_words_dates_and_ids():
    ids = lambda **p: [h["id"] for h in get(**p)]  # noqa: E731
    assert ids(q="Alena Hrubá") == ["S001"] and ids(q="hruba alena") == ["S001"]
    assert ids(q="kratochvil petr") == ["S002"]
    assert ids(q="1") == ["S001"] and ids(q="s1") == ["S001"] and ids(q="001") == ["S001"] and ids(pid="1") == ["S001"]
    assert ids(q="1. 3. 1954") == ["S001"] and ids(q="01.03.1954") == ["S001"] and ids(q="1954-03-01") == ["S001"]
    assert "S001" in ids(q="1954") and ids(q="545301/4170") == ["S001"] and ids(q="545301 4170") == ["S001"]
    assert "S001" in ids(q="žena G47.3") and "S002" not in ids(q="žena")
    assert ids(q="Hrubá 1960") == []  # všechna slova musí sedět


def test_lookup_returns_more_data_without_identity():
    h = get(q="S001")[0]
    for k in ("sex", "age", "severity", "device", "adherence_30d_pct", "adherence_category", "ess_last",
              "alerts", "next_visit", "matched"):
        assert k in h
    assert h["matched"] == ["ID"]
    assert get(q="Hrubá")[0]["matched"] == ["příjmení"]


def test_demo_app_tokens_can_be_disabled():
    from app.config import get_settings
    assert client.get("/api/v1/patient-app/demo-S011/summary", headers=AUTH).status_code == 200
    s = get_settings()
    s.demo_app_tokens = False
    try:
        assert client.get("/api/v1/patient-app/demo-S011/summary", headers=AUTH).status_code == 404
    finally:
        s.demo_app_tokens = True


def test_psg_protocol_is_not_an_ess_questionnaire():
    from app.services.patient_view import is_ess_response
    assert is_ess_response({"questionnaire": "https://somnoflow.example.org/fhir/Questionnaire/ess-cz|1.0"})
    assert not is_ess_response({"questionnaire": "https://somnoflow.example.org/fhir/Questionnaire/psg-protokol"})
    assert is_ess_response({"item": [{"linkId": "ess-total", "answer": [{"valueInteger": 5}]}]})
    assert is_ess_response({})  # starší záznam bez odkazu na dotazník
