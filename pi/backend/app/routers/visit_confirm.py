"""Potvrzení účasti na termínu SMS (docs/26 §7): `VISIT_CONFIRM_DAYS` dní před termínem (výchozí 4) dostane pacient
SMS „Potvrďte prosím účast odpovědí OK“. Odpověď přijme webhook SMS brány (`POST /sms/inbound`). Za potvrzení se
počítá jen „OK“ (bez ohledu na velikost písmen, mezery a tečku); jiná odpověď = nejasná: pacient dostane pokyn
odpovědět OK nebo zavolat a personál zprávu. Obsah SMS bez klinických údajů, jen pseudonym v logu.
"""

from __future__ import annotations

import re
from datetime import UTC, date, datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store
from app.config import get_settings
from app.routers import calendar
from app.services import datastore, sms

router = APIRouter(tags=["visit-confirm"])
STAGE = "visit_confirm"


def is_ok_reply(text: str) -> bool:
    """Jen „OK“: velikost písmen, mezery a jedna tečka/vykřičník na konci nevadí („ok“, „Ok.“, „ OK!“)."""
    return re.fullmatch(r"\s*ok\s*[.!]?\s*", text or "", flags=re.IGNORECASE) is not None


def request_text(a: dict) -> str:
    s = get_settings()
    contact = f" na tel. {s.ambulance_phone}" if s.ambulance_phone else ""
    return (f"ClinicFlow: máte termín ve spánkové ambulanci {calendar._when_cs(a)}. Potvrďte prosím účast odpovědí "
            f"OK na tuto SMS. Pokud nemůžete přijít, ozvěte se prosím{contact}.")


def _reply_texts() -> tuple[str, str]:
    s = get_settings()
    contact = f" na tel. {s.ambulance_phone}" if s.ambulance_phone else " ambulanci"
    return ("ClinicFlow: děkujeme, účast je potvrzená.",
            f"ClinicFlow: odpověď jsme nerozpoznali. Pro potvrzení účasti odpovězte prosím jen OK. "
            f"Pokud nemůžete přijít, zavolejte prosím{contact}.")


def dispatch_confirmations(today: date) -> list[dict]:
    """Každému objednanému termínu za 1 až N dní (N = VISIT_CONFIRM_DAYS) jednou SMS se žádostí o potvrzení."""
    days = get_settings().visit_confirm_days
    if days <= 0:
        return []
    out = []
    for a in calendar._all():
        if a.get("status") == "cancelled":
            continue
        until = (date.fromisoformat(a["start"][:10]) - today).days
        episode = f"{a['id']}@{a['start']}"
        if not 1 <= until <= days or store.notification_sent(a["patient_id"], STAGE, episode):
            continue
        r = sms.send_to_patient(a["patient_id"], calendar._display(a["patient_id"]), request_text(a),
                                f"{a['id']}-confirm")
        if r.ok:
            store.log_notification(a["patient_id"], STAGE, episode, r.provider)
            store.add_confirmation(a["id"], a["patient_id"], a["start"])
        out.append({"appointment_id": a["id"], "patient_id": a["patient_id"], "start": a["start"],
                    "days_before": until, "status": r.status})
    return out


def handle_reply(patient_id: str, text: str) -> dict:
    """Zpracuje odpověď pacienta k nejbližšímu termínu, který čeká na potvrzení."""
    now = datetime.now(UTC).isoformat(timespec="minutes")
    c = store.open_confirmation(patient_id, now)
    if not c:
        return {"status": "no_pending"}
    ok_text, unclear_text = _reply_texts()
    label = calendar._display(patient_id)
    if is_ok_reply(text):
        store.set_confirmation(c["appt_id"], "confirmed", text)
        sms.send_to_patient(patient_id, label, ok_text, f"{c['appt_id']}-confirmed")
        return {"status": "confirmed", "appointment_id": c["appt_id"]}
    store.set_confirmation(c["appt_id"], "unclear", text)
    sms.send_to_patient(patient_id, label, unclear_text, f"{c['appt_id']}-unclear")
    when = calendar._when_cs({"start": c["start"]})
    store.add_staff_message(patient_id, "visit_confirm", "medium", "Nejasná odpověď na potvrzení termínu",
                            f"{label}: na žádost o potvrzení termínu {when} odpověděl(a) „{text[:120]}“. "
                            "Doporučeno pacienta kontaktovat.")
    return {"status": "unclear", "appointment_id": c["appt_id"]}


class InboundIn(BaseModel):
    """Webhook SMS brány: příchozí SMS. Pacient se pozná podle telefonu uloženého se souhlasem."""
    from_: str = Field(alias="from", max_length=20)
    text: str = Field(max_length=500)


@router.post("/sms/inbound")
def inbound(body: InboundIn) -> dict:
    pid = store.patient_by_phone(body.from_)
    if not pid:
        return {"status": "unknown_sender"}  # neznámé číslo: nic neprozrazujeme, jen potvrdíme příjem
    return handle_reply(pid, body.text)


class SimReplyIn(BaseModel):
    patient_id: str = Field(pattern=r"^S\d{3,4}$")
    text: str = Field(max_length=500)


@router.post("/sim/sms-sim/reply")
def sim_reply(body: SimReplyIn) -> dict:
    """Odpověď pacienta v demu bez SMS brány (stejné zpracování jako /sms/inbound)."""
    if get_settings().sms_provider != "sim":
        raise HTTPException(409, "sms_provider_not_sim")
    return handle_reply(body.patient_id, body.text)


@router.post("/visit-confirmations/dispatch")
def dispatch_now() -> dict:
    """Ruční spuštění (jinak běží v rámci /notifications/dispatch)."""
    return {"sent": dispatch_confirmations(datastore.demo_today(datastore.snapshot())),
            "checked_at": datetime.now(UTC).isoformat(timespec="seconds")}
