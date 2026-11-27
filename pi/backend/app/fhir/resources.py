"""Buildery FHIR resources pro dotazník ESS a antropometrii (ID konvence: docs/05_FHIR_MODEL.md §2)."""

from __future__ import annotations

from datetime import UTC, datetime

from app.domain.ess import ESS_ITEMS, EssResult
from app.fhir import codes as c


def ts_id(now: datetime) -> str:
    # Milisekundy: dva lidé, kteří odešlou dotazník ve stejné sekundě, by si jinak přes PUT přepsali záznam.
    return now.strftime("%Y%m%d%H%M%S") + f"{now.microsecond // 1000:03d}"


def _obs(rid: str, patient_id: str, code: tuple[str, str, str], when: str, category: str, **value) -> dict:
    return {
        "resourceType": "Observation",
        "id": rid,
        "status": "final",
        "category": [{"coding": [{"system": c.OBS_CAT, "code": category}]}],
        "code": {"coding": [c.coding(code)], "text": code[2]},
        "subject": {"reference": f"Patient/{patient_id}"},
        "effectiveDateTime": when,
        **value,
    }


def ess_bundle_resources(
    patient_id: str,
    answers: dict[str, int],
    result: EssResult,
    height_cm: float | None,
    weight_kg: float | None,
    weight_method: str,
    bmi_value: float | None,
    now: datetime | None = None,
) -> list[dict]:
    now = now or datetime.now(UTC)
    when = now.isoformat(timespec="seconds")
    sid = ts_id(now)
    qr_id = f"{patient_id}-ess-{sid}"
    qr = {
        "resourceType": "QuestionnaireResponse",
        "id": qr_id,
        "questionnaire": f"{c.Q_ESS}|{c.Q_ESS_VERSION}",
        "status": "completed",
        "subject": {"reference": f"Patient/{patient_id}"},
        "authored": when,
        "source": {"reference": f"Patient/{patient_id}"},
        "item": [
            {"linkId": lid, "text": text, "answer": [{"valueInteger": answers[lid]}]} for lid, text in ESS_ITEMS
        ]
        + [{"linkId": "ess-total", "text": "Celkové skóre", "answer": [{"valueInteger": result.total}]}],
    }
    out = [
        qr,
        _obs(
            f"{patient_id}-esstotal-{sid}",
            patient_id,
            c.ESS_TOTAL,
            when,
            "survey",
            valueInteger=result.total,
            interpretation=[{"coding": [{"system": c.CS_ESS_INTERP, "code": result.code, "display": result.label}]}],
            derivedFrom=[{"reference": f"QuestionnaireResponse/{qr_id}"}],
        ),
    ]
    method = {"text": "zváženo" if weight_method == "measured" else "dotazem (uvedeno pacientem)"}
    if height_cm:
        out.append(_obs(f"{patient_id}-height-{sid}", patient_id, c.HEIGHT, when, "vital-signs",
                        valueQuantity={"value": height_cm, "unit": "cm", "system": c.UCUM, "code": "cm"},
                        method=method))
    if weight_kg:
        out.append(_obs(f"{patient_id}-weight-{sid}", patient_id, c.WEIGHT, when, "vital-signs",
                        valueQuantity={"value": weight_kg, "unit": "kg", "system": c.UCUM, "code": "kg"},
                        method=method))
    if bmi_value:
        out.append(_obs(f"{patient_id}-bmi-{sid}", patient_id, c.BMI, when, "vital-signs",
                        valueQuantity={"value": bmi_value, "unit": "kg/m2", "system": c.UCUM, "code": "kg/m2"}))
    return out
