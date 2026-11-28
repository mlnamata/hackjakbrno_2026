from datetime import date

import pytest

from app.domain import ess, sleep

ALL = {f"ess-{i}": 0 for i in range(1, 9)}


def test_ess_total_and_bands():
    assert ess.score(ALL).total == 0
    assert ess.score({**ALL, "ess-1": 3, "ess-2": 3}).code == "normal-high"  # 6
    assert ess.score({k: 3 for k in ALL}).total == 24
    assert ess.score({k: 3 for k in ALL}).code == "eds-severe"
    s8 = {**ALL, "ess-1": 2, "ess-2": 2, "ess-5": 3, "ess-7": 1}  # S001: ESS 8
    assert ess.score(s8).total == 8 and ess.score(s8).code == "normal-high"
    assert ess.score({**ALL, "ess-1": 3, "ess-2": 3, "ess-3": 3, "ess-4": 2}).code == "eds-mild"  # 11


def test_ess_rejects_incomplete_and_invalid():
    with pytest.raises(ValueError):
        ess.score({"ess-1": 1})
    with pytest.raises(ValueError):
        ess.score({**ALL, "ess-3": 4})
    with pytest.raises(ValueError):
        ess.score({**ALL, "ess-3": True})


def test_bmi_matches_source_reports():
    assert ess.bmi(158, 72) == 28.8  # S001 diagnostika
    assert ess.bmi(158, 74) == 29.6  # S001 titrace
    assert ess.bmi(None, 72) is None
    assert ess.bmi(10, 72) is None


def test_ahi_severity_fn_brno_bands():
    assert sleep.ahi_severity(38.8) == "severe"
    assert sleep.ahi_severity(30) == "moderate"
    assert sleep.ahi_severity(15) == "mild"
    assert sleep.ahi_severity(5) == "none"
    assert sleep.ahi_severity(None) is None


def test_adherence_s002_like():
    nights = [7.2] * 291 + [1.0] * 1 + [0] * 73  # 365 nocí, 291 ≥ 4 h
    a = sleep.adherence(nights)
    assert a.nights_ge4h == 291 and a.pct_ge4h == 79.7 and a.compliant and a.category == "good"
    assert sleep.adherence([0] * 10).category == "poor"
    assert sleep.adherence([5] * 6 + [0] * 4).category == "risk"


def test_vzp_codes():
    assert sleep.vzp_signal_code(False, True)[0] == "99977"
    assert sleep.vzp_signal_code(True, False)[0] == "99978"
    assert sleep.vzp_signal_code(True, True)[0] == "99979"


def test_entitlements():
    e = sleep.component_entitlements(date(2022, 11, 16), {"filtry": date(2026, 1, 10)}, date(2026, 11, 27))
    assert e["maska"]["entitled_now"] is True
    assert e["filtry"]["entitled_now"] is False and e["filtry"]["due"] == "2027-01-10"
    assert e["zvlhcovac"]["due"] == "2024-11-16"


def test_hpa_conversion_and_time_parse():
    assert sleep.hpa_to_cmh2o(7) == 7.1
    assert sleep.parse_hm("5h 53m") == 353
    assert sleep.parse_hm("5:47") == 347
    assert sleep.parse_hm("53m") == 53 and sleep.parse_hm("30 min") == 30
    assert sleep.parse_hm("7,5 min") == 7.5
    assert sleep.parse_hm("108.4 m") == 108.4
    assert sleep.parse_hm("05:53:30") == 353.5


def test_architecture_mismatch_from_s001_is_flagged():
    stages = {"NREM1": 108.4, "NREM2": 103, "NREM3": 53.5, "REM": 48.5}
    chk = sleep.check_sleep_architecture(stages, sleep.parse_hm("5h 53m"), trt_min=478.9, efficiency_pct=81.4)
    assert not chk.ok and len(chk.warnings) == 2 and "313.4" in chk.warnings[0] and "73.7" in chk.warnings[1]
    assert sleep.check_sleep_architecture(stages, 313.4).ok


def test_driving_risk_rule():
    """#54: řidič s těžkou OSA a nedostatečnou léčbou → varování driving_risk (profesionál high, skupina B medium)."""
    from datetime import date, timedelta

    from app.domain.alerts import Alert, AlertInput, Night, driving_risk

    today = date(2026, 11, 27)
    nights = {today - timedelta(days=k): Night(today - timedelta(days=k), 1.0) for k in (1, 2, 3)}
    base = {"today": today, "device_issued": date(2026, 1, 1), "nights": nights, "ahi_diag": 38.8}
    nu = [Alert("non_use", "high", "x", {})]
    assert driving_risk(AlertInput(**base, driving=None), nu) is None
    assert driving_risk(AlertInput(**base, driving="none"), nu) is None
    b = driving_risk(AlertInput(**base, driving="b"), nu)
    assert b and b.code == "driving_risk" and b.severity == "medium" and "nepoužívá přístroj" in b.text
    assert "návrh" in b.text and b.evidence["reasons"] == ["nepoužívá přístroj"]
    assert driving_risk(AlertInput(**base, driving="professional"), nu).severity == "high"
    mild = {**base, "ahi_diag": 12.0}
    assert driving_risk(AlertInput(**mild, driving="b"), nu) is None  # ne těžká OSA
    assert driving_risk(AlertInput(**base, driving="b"), []) is None  # léčba je v pořádku
    ess = driving_risk(AlertInput(**base, driving="b", ess_values=[8, 12]), [])
    assert ess and ess.evidence["reasons"] == ["ESS 12"]
