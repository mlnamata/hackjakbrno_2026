from datetime import UTC, date, datetime

import pytest

from app.fhir import alerts as a
from app.fhir import codes as c


def test_flag_shape_and_id():
    f = a.flag("S011", "non_use", "high", "3 noci po sobě < 4 h", {"nights": [1.2, 0, 0.5]}, date(2026, 11, 27))
    assert f["id"] == "S011-alert-non-use-20261127"
    assert f["status"] == "active" and f["subject"]["reference"] == "Patient/S011"
    assert f["code"]["coding"][0] == {"system": c.CS_ALERT, "code": "non_use", "display": "Nepoužívání přístroje"}
    assert f["extension"][0] == {"url": c.EXT_ALERT_SEVERITY, "valueCode": "high"}
    assert '"nights"' in f["extension"][1]["valueString"]


def test_acknowledge_keeps_history():
    f = a.flag("S011", "non_use", "high", "x", day=date(2026, 11, 27))
    ack = a.acknowledge(f, "MUDr. Demo", "volal jsem pacientovi", datetime(2026, 11, 28, 8, tzinfo=UTC))
    assert f["status"] == "active"  # originál beze změny
    assert ack["status"] == "inactive" and ack["period"]["end"] == "2026-11-28"
    assert ack["extension"][-1]["url"] == c.EXT_ALERT_ACK


def test_detected_issue_for_mismatch():
    di = a.detected_issue("S001", "Součet stadií 313,4 min ≠ TST 353 min",
                          implicated=["DiagnosticReport/S001-psg-20261110"], day=date(2026, 11, 27))
    assert di["resourceType"] == "DetectedIssue" and di["severity"] == "moderate" and di["status"] == "preliminary"
    assert di["implicated"][0]["reference"] == "DiagnosticReport/S001-psg-20261110"
    assert a.acknowledge(di, "MUDr. Demo")["status"] == "final"


def test_notification():
    n = a.notification("S011", "Přístroj jste 2 noci nepoužil(a).", datetime(2026, 11, 26, 9, tzinfo=UTC),
                       about="Flag/S011-alert-non-use-20261126")
    assert n["id"] == "S011-notif-20261126090000" and n["about"][0]["reference"].startswith("Flag/")


def test_rejects_unknown_values():
    with pytest.raises(ValueError):
        a.flag("S001", "neznamy", "high", "x")
    with pytest.raises(ValueError):
        a.flag("S001", "non_use", "urgent", "x")
    with pytest.raises(ValueError):
        a.notification("S001", "x", medium="email")
