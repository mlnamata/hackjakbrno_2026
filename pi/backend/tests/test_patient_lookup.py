from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def get(**params):
    r = client.get("/api/v1/patients/lookup", headers=AUTH, params=params)
    assert r.status_code == 200
    return r.json()


def test_lookup_returns_only_pseudonym_and_mask():
    hits = get(rc="545301/4170")
    assert [h["id"] for h in hits] == ["S001"]
    h = hits[0]
    assert h["display"].startswith("S001 · žena") and h["rc_masked"] == "545301/****" and h["birth_year"] == 1954
    assert h["initials"] == "A. H."
    assert "Hrubá" not in str(hits) and "4170" not in str(hits)  # jméno ani celé RČ nikdy ven


def test_lookup_by_name_without_diacritics_and_quick_search():
    assert "S001" in [h["id"] for h in get(family="hruba")]
    assert "S001" in [h["id"] for h in get(q="Hrubá")]
    assert [h["id"] for h in get(q="S001")] == ["S001"]
    assert [h["id"] for h in get(q="5453014170")] == ["S001"]
    assert [h["id"] for h in get(birth_date="1954-03-01", family="Hr")] == ["S001"]


def test_lookup_empty_criteria_and_no_match():
    assert get() == []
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
