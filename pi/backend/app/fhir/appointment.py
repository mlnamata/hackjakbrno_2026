"""FHIR Appointment z objednaného termínu (docs/05 §2: `{pid}-appt-{yyyymmdd}`). Z `Appointment` čte ClinicFlow
příští kontrolu (`next_visit`), varování `visit_due` i předkontrolní dotazník, takže kalendář tyto funkce krmí sám."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from app.domain.calendar import KINDS

SERVICE_SYSTEM = "https://somnoflow.example.org/fhir/CodeSystem/appointment-kind"


def _last_sunday(year: int, month: int) -> date:
    d = date(year, month, 31)
    return d - timedelta(days=(d.weekday() + 1) % 7)


def instant(local: str) -> str:
    """Místní čas ambulance „YYYY-MM-DDTHH:MM“ → FHIR instant s offsetem Europe/Prague (IRIS čas bez zóny odmítne).
    ponytail: pravidlo EU letního času místo zoneinfo, které bez balíčku tzdata (slim image) nefunguje."""
    dt = datetime.fromisoformat(local[:16])
    summer = _last_sunday(dt.year, 3) <= dt.date() < _last_sunday(dt.year, 10)
    return dt.strftime("%Y-%m-%dT%H:%M:00") + ("+02:00" if summer else "+01:00")


def build(a: dict) -> dict:
    kind = a["kind"]
    return {
        "resourceType": "Appointment", "id": a["id"],
        "status": "cancelled" if a["status"] == "cancelled" else "booked",
        "serviceType": [{"coding": [{"system": SERVICE_SYSTEM, "code": kind}], "text": KINDS[kind][0]}],
        "description": a.get("note") or KINDS[kind][0],
        "start": instant(a["start"]), "end": instant(a["end"]),
        "minutesDuration": int(a["minutes"]),
        "comment": f"Zdroj: {a['resource']}",
        "participant": [{"actor": {"reference": f"Patient/{a['patient_id']}"}, "status": "accepted"}],
    }
