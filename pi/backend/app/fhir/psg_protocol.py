"""FHIR QuestionnaireResponse z nočního protokolu technika (Questionnaire `psg-protokol`, shared/fhir/)."""

from __future__ import annotations

from datetime import UTC, datetime

from app.fhir import codes as c

QUESTIONNAIRE_URL = f"{c.BASE}/Questionnaire/psg-protokol"
FIELDS = ["exam", "exam_other", "height_cm", "weight_kg", "neck_cm", "waist_cm", "hip_cm", "thigh_cm", "bed", "device",
          "doctor", "pillows", "head_raised", "bp", "pulse", "temp_c", "ess", "av_consent", "lights_out", "eeg", "ecg",
          "mask_type", "mask_model", "mask_size", "notes", "conclusion", "patient_signed", "nurse_signed_by"]


def _ans(v):
    if isinstance(v, bool):
        return [{"valueBoolean": v}]
    if isinstance(v, int):
        return [{"valueInteger": v}]
    if isinstance(v, float):
        return [{"valueDecimal": v}]
    return [{"valueString": str(v)}]


def build_response(patient_id: str, protocol_id: str, p: dict, now: datetime | None = None) -> dict:
    now = now or datetime.now(UTC)
    items = [{"linkId": k, "answer": _ans(p[k])} for k in FIELDS if p.get(k) is not None and p.get(k) != ""]
    for step in ("connected", "saved", "disconnected"):
        s = {k: v for k, v in (p.get(step) or {}).items() if v}
        if s:
            items.append({"linkId": step, "item": [{"linkId": f"{step}.{k}", "answer": _ans(v)} for k, v in s.items()]})
    vent = {k: v for k, v in (p.get("ventilation") or {}).items() if v is not None}
    if vent:
        items.append({"linkId": "ventilation", "item": [{"linkId": f"ventilation.{k}", "answer": _ans(v)}
                                                        for k, v in vent.items()]})
    for i, r in enumerate(p.get("rows") or []):
        sub = [{"linkId": f"row.{k}", "answer": _ans(v)} for k, v in r.items() if v not in (None, "")]
        items.append({"linkId": "row", "text": f"řádek {i + 1}", "item": sub})
    return {
        "resourceType": "QuestionnaireResponse", "id": protocol_id, "status": "completed",
        "questionnaire": QUESTIONNAIRE_URL, "subject": {"reference": f"Patient/{patient_id}"},
        "authored": now.isoformat(timespec="seconds"), "item": items,
    }
