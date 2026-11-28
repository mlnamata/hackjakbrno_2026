# ruff: noqa: E501
"""Kalendář objednávání: pravidla, kolize, volné sloty, zápis do FHIR a návaznost na příští kontrolu."""

from datetime import date, datetime

from fastapi.testclient import TestClient

from app.domain import calendar as cal
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
TODAY = date(2026, 11, 27)  # CLOCK_TODAY v testech


def test_rules():
    d = cal.parse
    assert cal.validate("kontrola-pap", "Ambulance 1", d("2026-12-01T09:00"), d("2026-12-01T09:30"), TODAY) is None
    assert cal.validate("kontrola-pap", "Ambulance 1", d("2026-12-05T09:00"), d("2026-12-05T09:30"), TODAY) == "weekend"
    assert cal.validate("kontrola-pap", "Ambulance 1", d("2026-12-01T15:45"), d("2026-12-01T16:15"), TODAY) == "outside_hours"
    assert cal.validate("kontrola-pap", "Ambulance 1", d("2026-11-26T09:00"), d("2026-11-26T09:30"), TODAY) == "in_the_past"
    assert cal.validate("kontrola-pap", "Ambulance 1", d("2026-12-01T09:10"), d("2026-12-01T09:40"), TODAY) == "bad_step"
    assert cal.validate("kontrola-pap", "Pokoj 1", d("2026-12-01T09:00"), d("2026-12-01T09:30"), TODAY) == "resource_not_for_kind"
    # hospitalizace: nástup ve 13:00 (i o víkendu), pokoj do rána
    assert cal.validate("psg", "Pokoj 3", d("2026-12-05T13:00"), d("2026-12-06T07:00"), TODAY) is None
    assert cal.validate("psg", "Pokoj 3", d("2026-12-05T21:00"), d("2026-12-06T07:00"), TODAY) == "outside_lab_hours"
    assert cal.KINDS["psg"][1] == 18 * 60 and cal.room("Postel 2") == "Pokoj 2"
    closed = {date(2026, 12, 1)}  # zavřený den: nic nejde objednat, volné časy žádné
    assert cal.validate("kontrola-pap", "Ambulance 1", d("2026-12-01T09:00"), d("2026-12-01T09:30"), TODAY,
                        closed) == "closed_day"
    assert cal.free_slots([], "kontrola-pap", "Ambulance 1", date(2026, 12, 1), 30, TODAY, closed) == []
    assert cal.free_slots([], "psg", "Pokoj 1", date(2026, 12, 2), cal.LAB_MINUTES, TODAY) == ["2026-12-02T13:00"]


def test_free_slots_exclude_booked():
    busy = [{"id": "x", "patient_id": "S1", "start": "2026-12-01T09:00", "end": "2026-12-01T09:30", "status": "booked",
             "resource": "Ambulance 1"}]
    s = cal.free_slots(busy, "kontrola-pap", "Ambulance 1", date(2026, 12, 1), 30, TODAY)
    assert "09:00" not in "".join(t[11:] for t in s if t.startswith("2026-12-01T09:00")) and "2026-12-01T08:45" not in s
    assert "2026-12-01T09:30" in s and "2026-12-01T07:00" in s and "2026-12-01T15:30" in s and "2026-12-01T15:45" not in s
    assert cal.free_slots([], "kontrola-pap", "Ambulance 1", date(2026, 12, 5), 30, TODAY) == []  # sobota


def _book(pid="S001", start="2026-12-08T10:00", **kw):
    return client.post("/api/v1/appointments", headers=AUTH, json={"patient_id": pid, "start": start, **kw})


def test_create_conflict_move_cancel_and_next_visit():
    r = _book("S001", "2026-12-08T10:00", kind="kontrola-pap", resource="Ambulance 2")
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["id"].startswith("S001-appt-20261208") and j["end"] == "2026-12-08T10:30" and j["stored"] in ("fhir", "outbox")
    assert j["display"].startswith("S001")

    busy = _book("S002", "2026-12-08T10:15", resource="Ambulance 2")  # překryv na stejném zdroji
    assert busy.status_code == 409 and busy.json()["detail"]["conflicts"][0]["reason"] == "resource_busy"
    same = _book("S001", "2026-12-08T10:15", resource="Ambulance 1")  # stejný pacient jinde ve stejnou dobu
    assert same.status_code == 409 and same.json()["detail"]["conflicts"][0]["reason"] == "patient_busy"
    assert _book("S001", "2026-12-06T10:00").status_code == 422  # neděle
    assert _book("S999", "2026-12-08T11:00").status_code == 404

    rows = client.get("/api/v1/appointments?from=2026-12-08T00:00&to=2026-12-09T00:00", headers=AUTH).json()
    assert any(a["id"] == j["id"] for a in rows)
    assert client.get("/api/v1/appointments?from=2026-12-08T00:00&to=2026-12-09T00:00&patient_id=S002", headers=AUTH).json() == []

    mv = client.put(f"/api/v1/appointments/{j['id']}", headers=AUTH, json={"start": "2026-12-09T08:00"})
    assert mv.status_code == 200 and mv.json()["start"] == "2026-12-09T08:00"
    assert _book("S002", "2026-12-09T08:15", resource="Ambulance 2").status_code == 409  # nový čas drží zdroj

    assert client.delete(f"/api/v1/appointments/{j['id']}", headers=AUTH).json()["status"] == "cancelled"
    after = client.get("/api/v1/appointments?from=2026-12-09T00:00&to=2026-12-10T00:00", headers=AUTH).json()
    assert all(a["id"] != j["id"] for a in after)  # zrušené se nezobrazí
    assert client.put(f"/api/v1/appointments/{j['id']}", headers=AUTH, json={"start": "2026-12-10T08:00"}).status_code == 409


def test_seed_appointment_can_be_moved():
    seed = [a for a in client.get("/api/v1/appointments?from=2026-11-27T00:00&to=2028-12-31T00:00", headers=AUTH).json()
            if a["source"] == "fhir"]
    assert seed, "seed má mít FHIR termíny"
    a = seed[0]
    start = datetime.strptime(a["start"], "%Y-%m-%dT%H:%M")
    assert a["display"] and a["kind"] in cal.KINDS and start.year >= 2026
    r = client.delete(f"/api/v1/appointments/{a['id']}", headers=AUTH)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    ids = [x["id"] for x in client.get("/api/v1/appointments?from=2026-11-27T00:00&to=2028-12-31T00:00", headers=AUTH).json()]
    assert a["id"] not in ids


def test_slots_endpoint_and_meta():
    s = client.get("/api/v1/appointments/slots?day=2026-12-14&kind=kontrola-pap", headers=AUTH).json()
    assert set(s["resources"]) == {"Ambulance 1", "Ambulance 2"} and s["resources"]["Ambulance 1"]
    lab = client.get("/api/v1/appointments/slots?day=2026-12-14&kind=psg", headers=AUTH).json()
    assert set(lab["resources"]) == set(cal.BEDS)
    m = client.get("/api/v1/appointments/meta", headers=AUTH).json()
    assert {k["code"] for k in m["kinds"]} == set(cal.KINDS) and m["today"] == "2026-11-27"


def test_sms_on_create_move_cancel(monkeypatch):
    from app.services import sms as sms_mod
    sent = []
    real = sms_mod.send_to_patient

    def spy(pid, label, text, ref):
        sent.append((pid, text))
        return real(pid, label, text, ref)

    monkeypatch.setattr(sms_mod, "send_to_patient", spy)
    r = _book("S010", "2026-12-15T09:00", resource="Ambulance 1").json()
    assert r["sms"]["status"] == "delivered" and sent[-1][0] == "S010"
    assert "máte objednaný termín" in sent[-1][1] and "15. 12. 2026 v 09:00" in sent[-1][1]
    assert "diagnóz" not in sent[-1][1].lower() and "AHI" not in sent[-1][1]  # bez klinických údajů

    mv = client.put(f"/api/v1/appointments/{r['id']}", headers=AUTH, json={"start": "2026-12-16T09:30"}).json()
    assert mv["sms"]["status"] == "delivered" and "změněn" in sent[-1][1] and "16. 12. 2026 v 09:30" in sent[-1][1]
    note_only = client.put(f"/api/v1/appointments/{r['id']}", headers=AUTH, json={"note": "ORL"}).json()
    assert note_only["sms"]["status"] == "not_needed"  # beze změny času SMS nejde

    n = len(sent)
    quiet = client.delete(f"/api/v1/appointments/{r['id']}?notify=false", headers=AUTH).json()
    assert quiet["sms"]["status"] == "not_requested" and len(sent) == n

    r2 = _book("S011", "2026-12-17T09:00", notify=False).json()
    assert r2["sms"]["status"] == "not_requested"
    c = client.delete(f"/api/v1/appointments/{r2['id']}", headers=AUTH).json()
    assert c["sms"]["status"] == "delivered" and "zrušen" in sent[-1][1]
    again = client.delete(f"/api/v1/appointments/{r2['id']}", headers=AUTH).json()
    assert again["sms"]["status"] == "not_needed"


def test_demo_seed_is_realistic_and_conflict_free():
    from app import store
    from app.seed import demo_calendar
    store.delete_local_appointments()
    n = demo_calendar.seed(force=True)
    assert n > 60
    assert demo_calendar.seed() == 0  # podruhé nic nepřidá
    rows = client.get("/api/v1/appointments?from=2026-11-01T00:00&to=2027-02-01T00:00&include_cancelled=true", headers=AUTH).json()
    local = [a for a in rows if a["source"] == "local"]
    assert len(local) == n
    res = {a["resource"] for a in local}
    assert {"Ambulance 1", "Ambulance 2"} <= res and any(r.startswith("Pokoj") for r in res)
    # žádné dvě kolize na stejném zdroji ani u stejného pacienta
    for i, a in enumerate(local):
        for b in local[i + 1:]:
            if cal.overlaps(cal.parse(a["start"]), cal.parse(a["end"]), cal.parse(b["start"]), cal.parse(b["end"])):
                assert a["resource"] != b["resource"] and a["patient_id"] != b["patient_id"], (a["id"], b["id"])
    # ambulance jen v pracovní dny a ordinační době, noc ve večerních hodinách
    for a in local:
        s = cal.parse(a["start"])
        if a["kind"] in ("psg", "titrace"):
            assert s.hour == 13  # hospitalizace: nástup ve 13:00
        else:
            assert s.weekday() < 5 and 7 <= s.hour < 16
    again = client.post("/api/v1/sim/calendar/seed", headers=AUTH).json()
    assert again["removed"] == n and again["created"] == n  # stejný seed = stejný kalendář
    store.delete_local_appointments()


def test_bulk_cancel_one_sms_per_patient(monkeypatch):
    """#72: hromadné zrušení dne (nemoc lékaře): každý pacient jednu SMS za všechny své termíny, bez interního důvodu."""
    from app.services import sms as sms_mod
    sent = []
    real = sms_mod.send_to_patient

    def spy(pid, label, text, ref):
        sent.append((pid, text))
        return real(pid, label, text, ref)

    monkeypatch.setattr(sms_mod, "send_to_patient", spy)
    _book("S012", "2026-12-22T09:00", resource="Ambulance 2", notify=False)
    _book("S012", "2026-12-22T11:00", resource="Ambulance 2", notify=False)
    _book("S013", "2026-12-22T10:00", resource="Ambulance 2", notify=False)
    other = _book("S014", "2026-12-22T10:00", resource="Ambulance 1", notify=False).json()
    sent.clear()
    r = client.post("/api/v1/appointments/bulk-cancel", headers=AUTH, json={
        "date_from": "2026-12-22", "resource": "Ambulance 2", "reason": "nemoc MUDr. X"}).json()
    assert r["cancelled"] >= 3 and set(r["sms"]) >= {"S012", "S013"} and "S014" not in r["sms"]
    s012 = [t for p, t in sent if p == "S012"]
    assert len(s012) == 1 and "termíny" in s012[0] and "9:00" in s012[0] and "11:00" in s012[0]
    assert all("nemoc" not in t for _, t in sent)  # interní důvod do SMS nejde
    day = client.get("/api/v1/appointments?from=2026-12-22T00:00&to=2026-12-23T00:00", headers=AUTH).json()
    assert all(a["status"] == "cancelled" for a in day if a["resource"] == "Ambulance 2")
    assert next(a for a in day if a["id"] == other["id"])["status"] == "booked"  # jiná ambulance zůstala
    again = client.post("/api/v1/appointments/bulk-cancel", headers=AUTH, json={
        "date_from": "2026-12-22", "resource": "Ambulance 2", "reason": "znovu"}).json()
    assert again["cancelled"] == 0
    bad = {"date_from": "2026-12-23", "date_to": "2026-12-22", "reason": "xxx"}
    assert client.post("/api/v1/appointments/bulk-cancel", headers=AUTH, json=bad).status_code == 422


def test_visit_reminder_has_hour_and_patient_app_lists_appointments():
    from app.routers.calendar import visit_time
    from app.routers.notifications import visit_reminder_text

    r = _book("S015", "2026-12-18T10:30", resource="Ambulance 1", notify=False).json()
    assert visit_time("S015", "2026-12-18") == "10:30"
    assert "18. 12. 2026 v 10:30" in visit_reminder_text("2026-12-18", 3, "", visit_time("S015", "2026-12-18"))
    rows = client.get("/api/v1/patient-app/demo-S015/appointments", headers=AUTH).json()
    mine = next(x for x in rows if x["start"] == "2026-12-18T10:30")
    assert mine["title"] and mine["place"].startswith("Spánková ambulance") and mine["status"] == "booked"
    assert "note" not in mine
    client.delete(f"/api/v1/appointments/{r['id']}?notify=false", headers=AUTH)
