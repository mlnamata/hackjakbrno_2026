from datetime import datetime

from fastapi.testclient import TestClient

from app.domain import calendar as cal
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
START = datetime(2026, 12, 3, 9, 0)


def it(start, end, title="Echokardiografie", dept="Kardiologie", cat="exam", kind=None):
    return {"start": start, "end": end, "title": title, "department": dept, "category": cat, "kind": kind}


def codes(items, sick=(), kind="kontrola-pap"):
    return [h["code"] for h in cal.context_hints(START, kind, items, list(sick))]


def test_same_day_lab_night_duplicate_hospital_near_and_sick():
    assert codes([it("2026-12-03T13:00", "2026-12-03T13:30")]) == ["same_day"]
    assert codes([it("2026-12-02T20:00", "2026-12-03T06:00", "Polysomnografie", "Spánkové centrum", "lab", "psg")]) \
        == ["same_day"]  # noc končí ráno v den termínu
    assert codes([it("2026-12-02T08:00", "2026-12-02T08:30", "Polysomnografie", "Spánkové centrum", "lab", "psg")]) \
        == ["after_lab_night"]
    assert codes([it("2026-12-20T09:00", "2026-12-20T09:30", "Kontrola PAP", "Spánkové centrum", "visit",
                     "kontrola-pap")]) == ["duplicate"]
    assert codes([it("2026-12-08T07:00", "2026-12-11T07:00", "Operace", "Chirurgie", "surgery")]) == ["hospital_near"]
    assert codes([it("2026-12-05T10:00", "2026-12-05T10:30")]) == ["near"]
    assert codes([it("2026-12-20T10:00", "2026-12-20T10:30")]) == []
    assert codes([], [{"date_from": "2026-12-01", "date_to": None}]) == ["patient_sick"]
    hints = cal.context_hints(START, "kontrola-pap", [it("2026-12-05T10:00", "2026-12-05T10:30"),
                                                       it("2026-12-03T13:00", "2026-12-03T13:30")], [])
    assert [h["severity"] for h in hints] == ["warn", "info"]  # závažnější první


def test_context_endpoint_combines_sleep_center_and_nis():
    meta = client.get("/api/v1/appointments/meta", headers=AUTH).json()
    r = client.get("/api/v1/appointments/context", headers=AUTH,
                   params={"patient_id": "S001", "start": f"{meta['today']}T09:00"})
    assert r.status_code == 200
    b = r.json()
    assert b["nis"] in ("nis-a", "nis-b") and b["nis_error"] is None
    assert any(i["source"] in ("nis-a", "nis-b") for i in b["items"])  # rozvrh jiných oddělení z NIS
    assert "SQM^S25" in b["exchange"] or "Appointment?" in b["exchange"]
    assert all({"severity", "code", "text"} <= set(h) for h in b["hints"])
    assert client.get("/api/v1/appointments/context", headers=AUTH,
                      params={"patient_id": "S999", "start": f"{meta['today']}T09:00"}).status_code == 404
