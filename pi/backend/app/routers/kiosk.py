"""Tabletový dotazník (kiosk). Kostra: token 'demo' → demo pacient S900.

TODO Claude-2 (issue „Kiosk sessions“): POST /kiosk/sessions (personál vytvoří QR pro pacienta),
expirace tokenu, jednorázové použití, GET /kiosk/sessions/{token} s pseudonymem pacienta.
"""

from __future__ import annotations

from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store
from app.domain import ess
from app.fhir.client import FhirClient, FhirError
from app.fhir.resources import ess_bundle_resources

router = APIRouter(prefix="/kiosk", tags=["kiosk"])

DEMO_PATIENT = {
    "resourceType": "Patient",
    "id": "S900",
    "identifier": [{"system": "https://somnoflow.example.org/fhir/sid/pseudonym", "value": "S900"}],
    "gender": "unknown",
    "meta": {"tag": [{"system": "https://somnoflow.example.org/fhir/tag", "code": "demo"}]},
}


class SubmitIn(BaseModel):
    answers: dict[str, int]
    height_cm: float | None = Field(default=None, ge=50, le=250)
    weight_kg: float | None = Field(default=None, ge=20, le=350)
    weight_method: Literal["measured", "reported"] = "reported"
    neck_cm: float | None = Field(default=None, ge=20, le=80)


@router.post("/sessions/{token}/submit")
def submit(token: str, body: SubmitIn) -> dict:
    if token != "demo":
        raise HTTPException(404, "unknown_token")
    patient_id = DEMO_PATIENT["id"]
    try:
        result = ess.score(body.answers)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    bmi_value = ess.bmi(body.height_cm, body.weight_kg)
    resources = ess_bundle_resources(patient_id, body.answers, result, body.height_cm, body.weight_kg,
                                     body.weight_method, bmi_value)
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction([DEMO_PATIENT, *resources])
    except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox (dosype ho health), chyby v kódu nepolykáme
        store.add_outbox("fhir-transaction", [DEMO_PATIENT, *resources], error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    return {
        "ess_total": result.total,
        "interpretation": {"code": result.code, "label": result.label},
        "bmi": bmi_value,
        "stored": stored,
        "fhir_ids": [f"{r['resourceType']}/{r['id']}" for r in resources],
    }
