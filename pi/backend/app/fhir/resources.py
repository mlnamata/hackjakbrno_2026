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
    return [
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
    ] + anthro_resources(patient_id, sid, when, height_cm, weight_kg, weight_method, bmi_value)


def anthro_resources(patient_id: str, sid: str, when: str, height_cm: float | None, weight_kg: float | None,
                     weight_method: str, bmi_value: float | None) -> list[dict]:
    """Výška, váha a BMI z tabletu (i z dotazníku bez ESS)."""
    out: list[dict] = []
    method = {"text": "zváženo" if weight_method == "measured" else "dotazem (uvedeno pacientem)"}
    if height_cm:
        out.append(_obs(f"{patient_id}-height-{sid}", patient_id, c.HEIGHT, when, "vital-signs",
                        valueQuantity={"value": height_cm, "unit": "cm", "system": c.UCUM, "code": "cm"}))
    if weight_kg:
        out.append(_obs(f"{patient_id}-weight-{sid}", patient_id, c.WEIGHT, when, "vital-signs",
                        valueQuantity={"value": weight_kg, "unit": "kg", "system": c.UCUM, "code": "kg"},
                        method=method))
    if bmi_value:
        out.append(_obs(f"{patient_id}-bmi-{sid}", patient_id, c.BMI, when, "vital-signs",
                        valueQuantity={"value": bmi_value, "unit": "kg/m2", "system": c.UCUM, "code": "kg/m2"}))
    return out


def _q(value: float, unit: str, code: str | None = None) -> dict:
    return {"value": value, "unit": unit, "system": c.UCUM, "code": code or unit}


def body_vitals_resources(patient_id: str, sid: str, when: str, *, waist_cm: float | None = None,
                          hip_cm: float | None = None, height_cm: float | None = None, bp_sys: int | None = None,
                          bp_dia: int | None = None, heart_rate: int | None = None) -> list[dict]:
    """Obvod pasu a boků, poměry pas/boky a pas/výška, krevní tlak a tepová frekvence z tabletu (docs/05 §2–3).
    ID `{pid}-{waist|hip|whr|whtr|bp|hr}-{ts}`; poměry mají derivedFrom na měření, ze kterých vznikly."""
    from app.domain.ess import waist_height_ratio, waist_hip_ratio

    out: list[dict] = []
    ref = lambda kind: {"reference": f"Observation/{patient_id}-{kind}-{sid}"}  # noqa: E731
    if waist_cm:
        out.append(_obs(f"{patient_id}-waist-{sid}", patient_id, (c.CS_SLEEP, "waist-circ", "Obvod pasu"), when, "exam",
                        valueQuantity=_q(waist_cm, "cm")))
        out[-1]["code"]["coding"].append(c.coding(c.LOINC_ALIAS["waist-circ"]))
    if hip_cm:
        out.append(_obs(f"{patient_id}-hip-{sid}", patient_id, (c.CS_SLEEP, "hip-circ", "Obvod boků"), when, "exam",
                        valueQuantity=_q(hip_cm, "cm")))
    whr = waist_hip_ratio(waist_cm, hip_cm)
    if whr is not None:
        out.append(_obs(f"{patient_id}-whr-{sid}", patient_id, (c.CS_SLEEP, "waist-hip-ratio", "Poměr pas/boky"), when,
                        "exam", valueQuantity=_q(whr, "{ratio}"), derivedFrom=[ref("waist"), ref("hip")]))
    whtr = waist_height_ratio(waist_cm, height_cm)
    if whtr is not None:
        derived = [ref("waist")] + ([ref("height")] if height_cm else [])
        out.append(_obs(f"{patient_id}-whtr-{sid}", patient_id, (c.CS_SLEEP, "waist-height-ratio", "Poměr pas/výška"),
                        when, "exam", valueQuantity=_q(whtr, "{ratio}"), derivedFrom=derived))
    if bp_sys and bp_dia:
        out.append(_obs(f"{patient_id}-bp-{sid}", patient_id, c.BP_PANEL, when, "vital-signs", component=[
            {"code": {"coding": [c.coding(c.BP_SYS)]}, "valueQuantity": _q(bp_sys, "mm[Hg]")},
            {"code": {"coding": [c.coding(c.BP_DIA)]}, "valueQuantity": _q(bp_dia, "mm[Hg]")}]))
    if heart_rate:
        out.append(_obs(f"{patient_id}-hr-{sid}", patient_id, c.HEART_RATE, when, "vital-signs",
                        valueQuantity=_q(heart_rate, "/min")))
    return out
