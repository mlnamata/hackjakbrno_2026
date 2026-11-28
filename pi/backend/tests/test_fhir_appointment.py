"""FHIR Appointment z kalendáře musí mít čas se zónou (IRIS jinak odmítne `instant`, termín skončí v outboxu)."""

from app.domain.calendar import KINDS
from app.fhir.appointment import build, instant


def test_instant_has_prague_offset():
    assert instant("2026-12-16T09:30") == "2026-12-16T09:30:00+01:00"
    assert instant("2027-07-01T08:00") == "2027-07-01T08:00:00+02:00"
    assert instant("2027-03-28T10:00") == "2027-03-28T10:00:00+02:00"  # poslední neděle v březnu = letní čas
    assert instant("2026-10-25T10:00") == "2026-10-25T10:00:00+01:00"  # poslední neděle v říjnu = zimní čas


def test_build_uses_instants():
    a = build({"id": "S001-appt-20261216", "kind": next(iter(KINDS)),
               "status": "booked", "start": "2026-12-16T09:30", "end": "2026-12-16T09:50", "minutes": 20,
               "resource": "ambulance", "patient_id": "S001"})
    assert a["start"].endswith("+01:00") and a["end"] == "2026-12-16T09:50:00+01:00"
