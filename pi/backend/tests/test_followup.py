from datetime import date

from fastapi.testclient import TestClient

from app.domain import followup as fu
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
T = date(2026, 11, 27)


def test_round_dates_last_year_only_and_off():
    ds = fu.round_dates(date(2024, 1, 1), T, 90)
    assert ds and all((T - d).days < 365 for d in ds) and ds == sorted(ds)
    assert fu.round_dates(None, T, 90) == [] and fu.round_dates(date(2024, 1, 1), T, 0) == []


def test_assign_and_due_now():
    ds = [date(2026, 6, 1), date(2026, 8, 30), date(2026, 11, 28 - 1)]
    rs = fu.assign(ds, [(date(2026, 5, 25), 7)], 90, set())
    assert rs[0].ess == 7 and rs[1].ess is None  # ESS 7 dní před termínem se počítá
    assert fu.due_now(rs, T, None) == rs[-1]
    assert fu.due_now(rs, T, date(2026, 12, 5)) is None  # kontrola za 8 dní: pokryje dotazník před kontrolou
    sent = fu.assign(ds, [], 90, {ds[-1].isoformat()})
    assert fu.due_now(sent, T, None) is None  # každé kolo jen jednou


def test_findings_deterministic():
    rs = [fu.Round(date(2026, 3, 1), 6), fu.Round(date(2026, 6, 1), None), fu.Round(date(2026, 9, 1), None),
          fu.Round(date(2026, 11, 20), 13)]
    adh = {"2026-03-01": 90.0, "2026-06-01": 50.0, "2026-09-01": 80.0, "2026-11-20": 85.0}
    codes = {f["code"] for f in fu.findings(rs, adh)}
    assert codes == {"ess_eds", "ess_worse", "eds_despite_adherence", "low_adherence", "unanswered"}
    assert fu.findings([fu.Round(date(2026, 3, 1), 12), fu.Round(date(2026, 6, 1), 5)], {}) == [
        {"code": "ess_better", "severity": "info", "text": "ESS se za rok zlepšilo o 7 b. (12 → 5)."}]


def test_api_overview():
    r = client.get("/api/v1/patients/S030/followup", headers=AUTH)
    assert r.status_code == 200
    j = r.json()
    assert j["interval_days"] == 90 and j["enabled"] and j["rounds"]
    assert {x["status"] for x in j["rounds"]} <= {"answered", "open", "missed"}
    assert any(x["ess"] is not None for x in j["rounds"]) and j["ess_year"]  # syntetická kola z aplikace
    assert client.get("/api/v1/patients/S001/followup", headers=AUTH).json()["rounds"] == []  # terapie < 90 dní
    assert all(set(x) >= {"due", "ess", "adherence_pct", "ahi"} for x in j["rounds"])
    assert client.get("/api/v1/patients/S999/followup", headers=AUTH).status_code == 404
