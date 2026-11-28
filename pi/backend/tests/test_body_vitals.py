"""Tablet: obvod pasu a boků, TK, TF a poměry pas/boky, pas/výška (deterministicky, do FHIR i do detailu)."""

from fastapi.testclient import TestClient

from app.domain import ess
from app.main import app
from app.services.patient_view import PatientView

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ANSWERS = {f"ess-{i}": 1 for i in range(1, 9)}


def test_ratios():
    assert ess.waist_hip_ratio(94, 104) == 0.9
    assert ess.waist_height_ratio(81, 158) == 0.51
    assert ess.waist_hip_ratio(94, None) is None and ess.waist_height_ratio(None, 170) is None


def test_submit_writes_vitals_and_ratios():
    r = client.post("/api/v1/kiosk/sessions/demo/submit", headers=AUTH, json={
        "answers": ANSWERS, "height_cm": 170, "weight_kg": 80, "waist_cm": 94, "hip_cm": 104,
        "bp_sys": 135, "bp_dia": 85, "heart_rate": 72})
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["waist_hip_ratio"] == 0.9 and b["waist_height_ratio"] == 0.55
    ids = b["fhir_ids"]
    for kind in ("waist", "hip", "whr", "whtr", "bp", "hr"):
        assert any(i.startswith(f"Observation/S900-{kind}-") for i in ids), kind


def test_blood_pressure_validation():
    bad = [{"bp_sys": 120}, {"bp_sys": 80, "bp_dia": 90}, {"heart_rate": 300}, {"waist_cm": 10}]
    for extra in bad:
        r = client.post("/api/v1/kiosk/sessions/demo/submit", headers=AUTH, json={"answers": ANSWERS, **extra})
        assert r.status_code == 422, extra


def test_detail_shows_vitals():
    from datetime import date

    from app.fhir.resources import body_vitals_resources
    from app.services import datastore

    res = datastore.snapshot()["S001"]
    new = body_vitals_resources("S001", "20261127090000000", "2026-11-27T09:00:00+00:00", waist_cm=81, hip_cm=112,
                                height_cm=158, bp_sys=121, bp_dia=67, heart_rate=68)
    whtr = next(o for o in new if o["id"].startswith("S001-whtr-"))
    assert {"reference": "Observation/S001-height-20261127090000000"} in whtr["derivedFrom"]
    a = PatientView({**res, "Observation": res["Observation"] + new}, date(2026, 11, 27)).detail()["anthropometry"]
    assert (a["waist_cm"], a["hip_cm"], a["waist_hip_ratio"], a["waist_height_ratio"]) == (81, 112, 0.72, 0.51)
    assert (a["bp_sys"], a["bp_dia"], a["heart_rate"]) == (121, 67, 68)
