"""FHIR Appointment z objednaného termínu (docs/05 §2: `{pid}-appt-{yyyymmdd}`). Z `Appointment` čte SomnoFlow
příští kontrolu (`next_visit`), varování `visit_due` i předkontrolní dotazník, takže kalendář tyto funkce krmí sám."""

from __future__ import annotations

from app.domain.calendar import KINDS

SERVICE_SYSTEM = "https://somnoflow.example.org/fhir/CodeSystem/appointment-kind"


def build(a: dict) -> dict:
    kind = a["kind"]
    return {
        "resourceType": "Appointment", "id": a["id"],
        "status": "cancelled" if a["status"] == "cancelled" else "booked",
        "serviceType": [{"coding": [{"system": SERVICE_SYSTEM, "code": kind}], "text": KINDS[kind][0]}],
        "description": a.get("note") or KINDS[kind][0],
        "start": a["start"] + ":00", "end": a["end"] + ":00",
        "minutesDuration": int(a["minutes"]),
        "comment": f"Zdroj: {a['resource']}",
        "participant": [{"actor": {"reference": f"Patient/{a['patient_id']}"}, "status": "accepted"}],
    }
