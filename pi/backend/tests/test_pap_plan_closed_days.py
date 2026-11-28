"""Plán kontrol na PAP (3 měsíce, rok, 2 roky) a zavřené dny v kalendáři (MVDr. Pavlacká, 28. 11.)."""

from datetime import date

from fastapi.testclient import TestClient

from app.domain.sleep import pap_visit_plan, visit_for
from app.main import app

H = {"Authorization": "Bearer test-token"}
c = TestClient(app, headers=H)


def test_plan_months_items_and_status():
    start = date(2025, 1, 10)
    plan = pap_visit_plan(start, date(2026, 3, 1), visits=[date(2025, 4, 14)])
    assert [(v["due"], v["months"]) for v in plan[:3]] == [("2025-04-10", 3), ("2026-01-10", 12), ("2027-01-10", 24)]
    assert plan[0]["items"] == [] and plan[0]["status"] == "done"
    assert plan[1]["items"] == ["hadice", "filtry", "maska"] and plan[1]["status"] == "next"  # 50 dní po termínu
    assert plan[2]["items"] == ["hadice", "filtry", "maska", "zvlhcovac"] and plan[2]["status"] == "planned"
    assert plan[1]["label"] == "Roční kontrola" and plan[2]["label"] == "Kontrola po 2 letech"
    late = pap_visit_plan(start, date(2026, 6, 1))
    assert late[0]["status"] == "missed" and late[1]["status"] == "missed" and late[2]["status"] == "next"
    assert visit_for(plan, date(2026, 2, 20))["months"] == 12 and visit_for(plan, date(2026, 6, 1)) is None
    # 3. rok bez zvlhčovače, 4. se zvlhčovačem
    far = pap_visit_plan(start, date(2028, 12, 1))
    assert "zvlhcovac" not in far[3]["items"] and "zvlhcovac" in far[4]["items"]


def test_patient_detail_has_plan():
    d = c.get("/api/v1/patients/S001").json()
    assert d["pap_plan"] and d["pap_plan"][0]["months"] == 3
    assert sum(v["status"] == "next" for v in d["pap_plan"]) <= 1


def test_closed_day_blocks_booking():
    day = "2026-12-03"  # čtvrtek po CLOCK_TODAY
    assert c.post("/api/v1/calendar/closed-days", json={"day": "2020-01-01"}).status_code == 422
    r = c.post("/api/v1/calendar/closed-days", json={"day": day, "reason": "Školení"},
               headers={**H, "x-staff-user": "lekar2", "x-staff-label": "MUDr.%20Test"})
    assert r.status_code == 201 and r.json()["created_by"] == "MUDr. Test"
    assert [x["day"] for x in c.get("/api/v1/calendar/closed-days?from=2026-12-01&to=2026-12-08").json()] == [day]
    book = c.post("/api/v1/appointments", json={"patient_id": "S001", "kind": "kontrola-pap", "resource": "Ambulance 1",
                                                "start": f"{day}T09:00"})
    assert book.status_code == 422 and book.json()["detail"] == "closed_day"
    slots = c.get(f"/api/v1/appointments/slots?day={day}").json()
    assert all(v == [] for v in slots["resources"].values())
    ctx = c.get(f"/api/v1/appointments/context?patient_id=S001&start={day}T09:00").json()
    assert ctx["hints"][0]["code"] == "closed_day"
    assert c.delete(f"/api/v1/calendar/closed-days/{day}").json() == {"opened": day}
    assert c.delete(f"/api/v1/calendar/closed-days/{day}").status_code == 404
    assert c.get(f"/api/v1/appointments/slots?day={day}").json()["resources"]["Ambulance 1"]
