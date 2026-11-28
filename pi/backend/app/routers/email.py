"""E-mailová upozornění pacienta (docs/28 §F3): nastavení v aplikaci, ověření odkazem, odhlášení jedním klikem."""

from __future__ import annotations

import re

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store
from app.fhir.client import FhirClient, FhirError
from app.routers.kiosk import _app_view
from app.services import email as mail

router = APIRouter(tags=["email"])
EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[A-Za-z]{2,}$")


def _consent(pid: str, active: bool) -> None:
    res = mail.consent_resource(pid, active)
    client = FhirClient()
    try:
        client.transaction([res])
    except (FhirError, httpx.HTTPError) as e:
        store.add_outbox("fhir-transaction", [res], error=str(e)[:300])
    finally:
        client.close()


def _view(pid: str) -> dict:
    e = store.get_email(pid)
    return {"has_email": bool(e), "email": e["email"] if e else None, "verified": bool(e and e["verified_at"]),
            "unsubscribed": bool(e and e["unsubscribed_at"]),
            "prefs": {**mail.DEFAULT_PREFS, **(e["prefs"] if e else {})},
            "events": {k: v[1] for k, v in mail.EVENTS.items()}}


class EmailIn(BaseModel):
    email: str = Field(max_length=254)
    consent: bool
    prefs: dict[str, bool] = {}


@router.get("/patient-app/{token}/email")
def get_my_email(token: str) -> dict:
    return _view(_app_view(token).id)


@router.put("/patient-app/{token}/email")
def put_my_email(token: str, body: EmailIn) -> dict:
    pid = _app_view(token).id
    if not body.consent:
        raise HTTPException(422, "consent_required")
    addr = body.email.strip().lower()
    if not EMAIL.match(addr):
        raise HTTPException(422, "invalid_email")
    before = store.get_email(pid)
    prefs = {k: bool(v) for k, v in body.prefs.items() if k in mail.EVENTS}
    store.set_email(pid, addr, {**mail.DEFAULT_PREFS, **prefs})
    out = _view(pid)
    if not out["verified"] and (not before or before["email"] != addr):
        out["verification"] = mail.send_verification(pid).status
        _consent(pid, True)
    return out


@router.post("/patient-app/{token}/email/resend")
def resend(token: str) -> dict:
    pid = _app_view(token).id
    e = store.get_email(pid)
    if not e or e["verified_at"]:
        raise HTTPException(409, "nothing_to_verify")
    return {**_view(pid), "verification": mail.send_verification(pid).status}


@router.delete("/patient-app/{token}/email")
def delete_my_email(token: str) -> dict:
    pid = _app_view(token).id
    if store.get_email(pid):
        store.delete_email(pid)
        _consent(pid, False)
    return _view(pid)


@router.get("/email/verify")
def verify(k: str) -> dict:
    pid = store.use_email_token(k, "verify")
    if not pid or not store.get_email(pid):
        raise HTTPException(404, "invalid_or_expired")
    store.email_flag(pid, "verified_at")
    return {"verified": True}


@router.get("/email/unsubscribe")
def unsubscribe(k: str) -> dict:
    pid = store.use_email_token(k, "unsubscribe")
    if not pid:
        raise HTTPException(404, "invalid")
    if store.get_email(pid):
        store.email_flag(pid, "unsubscribed_at")
        _consent(pid, False)
    return {"unsubscribed": True}


@router.get("/patients/{patient_id}/email")
def staff_email(patient_id: str) -> dict:
    """Personál vidí jen, jestli pacient e-mail má a jestli je ověřený (adresu maskovaně)."""
    e = store.get_email(patient_id)
    return {"has_email": bool(e), "verified": bool(e and e["verified_at"]),
            "unsubscribed": bool(e and e["unsubscribed_at"]), "masked": mail.mask_email(e["email"]) if e else None}


@router.post("/email/weekly/dispatch")
def weekly_dispatch() -> dict:
    """Týdenní souhrn (docs/28 §F5): spouští cron nebo personál, opakované volání do 7 dní nic nepošle."""
    return mail.dispatch_weekly()


@router.get("/email/log")
def email_log(limit: int = 50) -> list[dict]:
    return store.list_email_log(max(1, min(limit, 200)))
