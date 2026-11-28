from datetime import date, timedelta

from app.domain.alerts import AlertInput, Night, evaluate
from app.domain.escalation import non_use_streak
from app.domain.sleep import adherence, excused_nights

TODAY = date(2026, 11, 30)


def days(n):
    return [TODAY - timedelta(days=k) for k in range(n, 0, -1)]


def ep(start, end=None, ext=None, i=1):
    return {"id": i, "date_from": start, "date_to": end, "extended_until": ext}


def test_excused_nights_do_not_count_into_adherence():
    win = days(30)
    usage = {d: (0.0 if d >= TODAY - timedelta(days=5) else 6.0) for d in win}
    ex, long_eps = excused_nights([ep(TODAY - timedelta(days=5))], usage, TODAY)
    assert len(ex) == 5 and not long_eps
    a = adherence([usage[d] for d in win], [d in ex for d in win])
    assert a.pct_ge4h == 100.0 and a.nights_total == 25  # 25/25, ne 25/30 = 83 %
    assert adherence([usage[d] for d in win]).pct_ge4h == 83.3


def test_long_episode_only_14_nights_and_task():
    usage = {}
    ex, long_eps = excused_nights([ep(TODAY - timedelta(days=20))], usage, TODAY)
    assert len(ex) == 14 and long_eps and long_eps[0]["nights"] == 20
    ex2, long2 = excused_nights([ep(TODAY - timedelta(days=20), ext=TODAY)], usage, TODAY)
    assert len(ex2) == 20 and not long2  # lékař omluvu prodloužil


def test_used_night_counts_normally_and_yearly_cap():
    d0 = TODAY - timedelta(days=3)
    ex, _ = excused_nights([ep(d0)], {d0: 5.0}, TODAY)
    assert d0 not in ex and len(ex) == 2
    eps = [ep(TODAY - timedelta(days=200 - 15 * k), TODAY - timedelta(days=200 - 15 * k - 9), i=k) for k in range(4)]
    ex, _ = excused_nights(eps, {}, TODAY)
    assert len(ex) == 30  # 4 × 10 nocí, strop 30 za rok


def test_no_non_use_alert_or_streak_during_sickness():
    nights = {d: Night(d, 0.0, None, None) for d in days(10)}
    ex = set(days(3))
    i = AlertInput(today=TODAY, device_issued=TODAY - timedelta(days=200), nights=nights, excused=ex)
    assert "non_use" not in [a.code for a in evaluate(i)]
    assert non_use_streak(nights, TODAY, TODAY - timedelta(days=200), ex)[0] == 0
    assert non_use_streak(nights, TODAY, TODAY - timedelta(days=200))[0] >= 10
    i2 = AlertInput(today=TODAY, device_issued=TODAY - timedelta(days=200), nights=nights,
                    long_sickness=[{"id": 1, "date_from": "2026-11-01", "nights": 29}])
    assert "long_sickness" in [a.code for a in evaluate(i2)]


def test_sick_api_backdate_close_and_extend():
    from fastapi.testclient import TestClient

    from app.main import app
    client = TestClient(app)
    auth = {"Authorization": "Bearer test-token"}
    tok = client.get("/api/v1/patients/S013/app", headers=auth).json()["token"]
    today = date.fromisoformat(client.get("/api/v1/appointments/meta", headers=auth).json()["today"])
    old = (today - timedelta(days=30)).isoformat()
    assert client.post(f"/api/v1/patient-app/{tok}/diary", headers=auth,
                       json={"kind": "nemoc", "date_from": old}).status_code == 422  # víc než 7 dní zpětně
    e = client.post(f"/api/v1/patient-app/{tok}/diary", headers=auth,
                    json={"kind": "nemoc", "date_from": (today - timedelta(days=3)).isoformat()}).json()
    st = client.get(f"/api/v1/patient-app/{tok}/sick", headers=auth).json()
    assert st["excused_nights"] >= 1 and st["open_episode"]["id"] == e["id"] and st["max_nights"] == 14
    summary = client.get("/api/v1/patients/S013/pap/summary", headers=auth).json()
    assert summary["excused_nights"]
    assert client.post(f"/api/v1/patients/S013/sick/{e['id']}/extend", headers=auth,
                       json={"until": today.isoformat(), "note": "chřipka"}).json()["extended_until"]
    assert client.post(f"/api/v1/patient-app/{tok}/diary/{e['id']}/close", headers=auth).json()["closed"]
    assert client.get(f"/api/v1/patient-app/{tok}/sick", headers=auth).json()["open_episode"] is None
