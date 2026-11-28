"""Předkontrolní mikro-dotazník (#52, docs/22): pacient vyplní 2 až 7 dní před kontrolou ESS, potíže s léčbou a
komponenty, které skutečně potřebuje. Odpovědi předvyplní zprávu z kontroly. Přístup tokenem pacientské aplikace."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store
from app.domain import ess
from app.fhir.client import FhirClient, FhirError
from app.fhir.resources import ess_bundle_resources
from app.routers.kiosk import QUESTIONNAIRE, _app_view
from app.services import datastore

router = APIRouter(tags=["precheck"])

WINDOW_DAYS = 7  # dotazník jde vyplnit od 7 dní před kontrolou
PROBLEMS = {
    "maska": "tlak nebo netěsnost masky", "unik": "únik vzduchu u masky", "sucho": "sucho v ústech nebo nose",
    "tlak": "nepříjemný tlak vzduchu", "hluk": "hluk přístroje", "jine": "jiné potíže",
}
COMPONENTS = {"maska": "maska", "filtry": "filtry", "hadice": "hadice", "zvlhcovac": "zvlhčovač"}


def _state(token: str) -> dict:
    v = _app_view(token)
    nv = v.next_visit()
    days = (datetime.fromisoformat(nv).date() - v.today).days if nv else None
    demo = token.startswith("demo-")  # ukázkový token: výzva je vždy k dispozici
    due = demo or (days is not None and 0 <= days <= WINDOW_DAYS)
    since = (datetime.now(UTC) - timedelta(days=WINDOW_DAYS + 1)).isoformat(timespec="seconds")
    done = store.latest_precheck(v.id, since)
    ent = (v.detail().get("entitlements") or {})
    return {"v": v, "visit_date": nv, "days_to_visit": days, "due": due, "done": done, "entitlements": ent}


@router.get("/patient-app/{token}/precheck")
def get_precheck(token: str) -> dict:
    s = _state(token)
    ent = s["entitlements"]
    return {
        "patient_display": s["v"].display, "visit_date": s["visit_date"], "days_to_visit": s["days_to_visit"],
        "due": s["due"], "already_submitted": s["done"] is not None,
        "questionnaire": QUESTIONNAIRE,
        "problems": [{"code": k, "label": lbl} for k, lbl in PROBLEMS.items()],
        "components": [{"code": k, "label": lbl, "entitled_now": bool(ent.get(k, {}).get("entitled_now")),
                        "due": ent.get(k, {}).get("due")} for k, lbl in COMPONENTS.items()],
    }


class PrecheckIn(BaseModel):
    answers: dict[str, int]
    problems: list[str] = Field(default_factory=list)
    components: list[str] = Field(default_factory=list)
    note: str | None = Field(default=None, max_length=500)


@router.post("/patient-app/{token}/precheck")
def submit_precheck(token: str, body: PrecheckIn) -> dict:
    s = _state(token)
    if not s["due"]:
        raise HTTPException(409, "not_due")
    try:
        result = ess.score(body.answers)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    bad = [p for p in body.problems if p not in PROBLEMS] + [c for c in body.components if c not in COMPONENTS]
    if bad:
        raise HTTPException(422, f"invalid_choice: {', '.join(bad)}")
    not_entitled = [c for c in body.components if not s["entitlements"].get(c, {}).get("entitled_now")]
    if not_entitled:
        raise HTTPException(422, f"not_entitled: {', '.join(not_entitled)}")  # komponentu bez nároku nelze vybrat
    v = s["v"]
    now = datetime.now(UTC)
    resources = ess_bundle_resources(v.id, body.answers, result, None, None, "reported", None, now=now)
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction(resources)
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox
        store.add_outbox("fhir-transaction", resources, error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    store.add_precheck(v.id, s["visit_date"], {"ess_total": result.total, "ess_label": result.label,
                                               "problems": body.problems, "components": body.components,
                                               "note": (body.note or "").strip() or None})
    store.add_kiosk_submission(token, v.id, result.total, result.label, None, stored,
                               device="Před kontrolou (aplikace)")
    return {"ess_total": result.total, "interpretation": {"code": result.code, "label": result.label},
            "components": body.components, "stored": stored}
