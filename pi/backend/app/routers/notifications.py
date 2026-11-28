"""Upozornění na nepoužívání PAP (docs/19, #28): po 3 nocích SMS pacientovi, po 5 nocích zpráva lékaři.

Každý krok odejde za „epizodu“ (souvislou sérii nocí bez užití) jen jednou. Kontrola běží na pozadí každou hodinu
(NOTIFY_AUTORUN) a jde ji pustit ručně (POST /notifications/dispatch). SMS posílá app/services/sms.py.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, time

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app import store
from app.config import get_settings
from app.domain.escalation import nights_cs, non_use_streak, stages
from app.fhir import alerts as fhir_alerts
from app.fhir.client import FhirClient, FhirError
from app.routers.followup import dispatch_followups  # průběžné dotazníky mezi kontrolami (docs/29)
from app.services import datastore, sms
from app.services import email as mail
from app.services.patient_view import PatientView

router = APIRouter(tags=["notifications"])
SMS = sms.SIM  # zpětná kompatibilita: schránka simulátoru

PATIENT_TEXT = ("ClinicFlow: přístroj jste {n} po sobě nepoužil(a) nebo méně než 4 hodiny. Máte-li potíže s maskou "
                "nebo tlakem, ozvěte se prosím spánkové ambulanci{phone}.")
DOCTOR_TITLE = "Pacient nepoužívá PAP {n}"
DOCTOR_TEXT = ("{label}: přístroj nepoužívá {n} po sobě (od {start}). {sms} Doporučeno pacienta kontaktovat "
               "a zjistit příčinu (maska, tlak, komfort).")


def dispatch_once() -> dict:
    """Projde pacienty, pošle dosud neposlané SMS a zprávy lékaři. Idempotentní."""
    s = get_settings()
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    when = datetime.combine(today, time(9, 0), tzinfo=UTC)
    out_sms, out_doc, skipped, failed, resources = [], [], [], [], []
    for pid, res in sorted(data.items()):
        v = PatientView(res, today)
        streak, start = non_use_streak(v.night_map(), today, v.issued, v.sick()[0])
        todo = stages(streak, s.notify_patient_days, s.notify_doctor_days)
        if not todo or start is None:
            continue
        episode = start.isoformat()
        sms_note = "SMS pacientovi zatím nebyla odeslána."
        sms_done_before = store.notification_sent(pid, "patient_sms", episode)
        if sms_done_before:
            sms_note = "Pacientovi byla odeslána SMS."
        elif "patient_sms" in todo:
            phone = f" (tel. {s.ambulance_phone})" if s.ambulance_phone else ""
            text = PATIENT_TEXT.format(n=nights_cs(streak), phone=phone)
            r = sms.send_to_patient(pid, v.display, text, f"{pid}-{episode}")
            if r.ok:
                store.log_notification(pid, "patient_sms", episode, r.provider)
                mail.notify(pid, "non_use")
                flag = f"Flag/{pid}-alert-non-use-{today.strftime('%Y%m%d')}"
                com = fhir_alerts.notification(pid, text, when, medium="sms", about=flag)
                resources.append(com)
                out_sms.append({"patient_id": pid, "patient_display": v.display, "streak": streak,
                                "episode": episode, "provider": r.provider, "communication_id": com["id"],
                                "text": text})
                sms_note = "Pacientovi byla odeslána SMS."
            else:
                if r.status == "no_contact":  # čeká na souhlas a telefon, zkusí se při další kontrole
                    skipped.append({"patient_id": pid, "stage": "patient_sms", "reason": "no_contact"})
                else:
                    failed.append({"patient_id": pid, "stage": "patient_sms", "status": r.status, "detail": r.detail})
                why = "chybí telefon se souhlasem" if r.status == "no_contact" else "chyba brány"
                sms_note = f"SMS pacientovi se NEPODAŘILO odeslat ({why})."
        if "doctor_msg" in todo and not store.notification_sent(pid, "doctor_msg", episode):
            title = DOCTOR_TITLE.format(n=nights_cs(streak))
            text = DOCTOR_TEXT.format(label=v.display, n=nights_cs(streak), start=episode, sms=sms_note)
            mid = store.add_staff_message(pid, "non_use_escalation", "high", title, text)
            store.log_notification(pid, "doctor_msg", episode, f"message {mid}")
            doc_sms = sms.send_to_doctor(f"ClinicFlow: {title}. {v.display}.", f"{pid}-{episode}-doctor")
            out_doc.append({"patient_id": pid, "patient_display": v.display, "streak": streak, "episode": episode,
                            "message_id": mid, "doctor_sms": doc_sms.status if doc_sms else "not_configured"})
    precheck_sms = _precheck_sms(data, today, s)
    visit_sms = _visit_reminders(data, today, s)
    followup_sms = dispatch_followups(data, today)
    from app.routers.visit_confirm import dispatch_confirmations  # potvrzení účasti „OK“ (docs/26 §7)
    confirm_sms = dispatch_confirmations(today)
    stored = "none"
    if resources:
        client = FhirClient()
        try:
            client.transaction(resources)
            datastore.invalidate()
            stored = "fhir"
        except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox, SMS už odešla
            store.add_outbox("fhir-transaction", resources, error=str(e)[:500])
            stored = "outbox"
        finally:
            client.close()
    return {"sent": len(out_sms), "stored": stored, "notifications": out_sms, "doctor_messages": out_doc,
            "precheck_sms": precheck_sms, "visit_reminders": visit_sms, "followup_sms": followup_sms,
            "confirm_sms": confirm_sms,
            "failed": failed, "skipped": skipped, "checked_at": datetime.now(UTC).isoformat(timespec="seconds")}


def _precheck_sms(data: dict, today, s) -> list[dict]:
    """SMS s odkazem na předkontrolní dotazník (#52) `precheck_notify_days` dní před kontrolou, jednou za kontrolu."""
    if not s.public_base_url:
        return []  # bez veřejné adresy nemáme odkaz, který by SMS mohla nést
    out = []
    for pid, res in sorted(data.items()):
        v = PatientView(res, today)
        nv = v.next_visit()
        if not nv or not 0 <= (datetime.fromisoformat(nv).date() - today).days <= s.precheck_notify_days:
            continue
        if store.notification_sent(pid, "precheck", nv) or store.latest_precheck(pid, nv[:4] + "-01-01"):
            continue
        link = f"{s.public_base_url.rstrip('/')}/pacient/{store.get_or_create_app_token(pid)}/pred-kontrolou"
        days = (datetime.fromisoformat(nv).date() - today).days
        when = "dnes" if days == 0 else "zítra" if days == 1 else f"za {days} dny"
        text = (f"ClinicFlow: kontrola ve spánkové ambulanci je {when}. "
                f"Vyplňte prosím krátký dotazník (2 minuty): {link}")
        r = sms.send_to_patient(pid, v.display, text, f"{pid}-precheck-{nv}")
        if r.ok:
            store.log_notification(pid, "precheck", nv, r.provider)
            mail.notify(pid, "questionnaire")
            out.append({"patient_id": pid, "patient_display": v.display, "kind": "precheck", "visit": nv,
                        "provider": r.provider, "text": text})
    return out


def reminder_days(cfg: str) -> list[int]:
    """„3,1“ → [3, 1]; prázdné = připomínky vypnuté."""
    return sorted({int(x) for x in cfg.replace(" ", "").split(",") if x.isdigit()}, reverse=True)


def visit_reminder_text(visit: str, days: int, phone: str, at: str | None = None) -> str:
    d = datetime.fromisoformat(visit).date()
    when = "dnes" if days == 0 else "zítra" if days == 1 else f"za {days} dny" if days < 5 else f"za {days} dní"
    contact = f" na tel. {phone}" if phone else ""
    hour = f" v {at}" if at else ""  # čas z kalendáře (#72)
    return (f"ClinicFlow: připomínáme kontrolu ve spánkové ambulanci {when}, {d.day}. {d.month}. {d.year}{hour}. "
            f"Pokud nemůžete přijít, ozvěte se prosím{contact}.")


def _visit_reminders(data: dict, today, s) -> list[dict]:
    """SMS připomenutí blížící se kontroly VISIT_REMINDER_DAYS dní předem (výchozí 3 a 1), každá jednou za kontrolu.
    Bez telefonu a souhlasu pacienta (režim webhook) se nepošle; obsah bez klinických údajů."""
    days_list = reminder_days(s.visit_reminder_days)
    out = []
    for pid, res in sorted(data.items()):
        v = PatientView(res, today)
        nv = v.next_visit()
        if not nv:
            continue
        days = (datetime.fromisoformat(nv).date() - today).days
        stage = f"visit_reminder_{days}"
        if days not in days_list or store.notification_sent(pid, stage, nv):
            continue
        from app.routers.calendar import visit_time  # hodina termínu z kalendáře, když tam je

        text = visit_reminder_text(nv, days, s.ambulance_phone, visit_time(pid, nv))
        r = sms.send_to_patient(pid, v.display, text, f"{pid}-visit-{nv}-{days}")
        if r.ok:
            store.log_notification(pid, stage, nv, r.provider)
            mail.notify(pid, "visit")
        out.append({"patient_id": pid, "patient_display": v.display, "visit": nv, "days_before": days,
                    "status": r.status, "provider": r.provider, "text": text})
    return out


@router.post("/notifications/dispatch")
def dispatch() -> dict:
    return dispatch_once()


@router.get("/notifications/config")
def notification_config() -> dict:
    """Nastavení bez tajných údajů (stránka Nastavení)."""
    s = get_settings()
    return {"provider": s.sms_provider, "patient_days": s.notify_patient_days, "doctor_days": s.notify_doctor_days,
            "autorun": s.notify_autorun, "interval_min": s.notify_interval_min,
            "webhook_configured": bool(s.sms_webhook_url), "doctor_sms_configured": bool(s.doctor_notify_phone),
            "ambulance_phone_set": bool(s.ambulance_phone), "visit_reminder_days": reminder_days(s.visit_reminder_days),
            "followup_interval_days": s.followup_interval_days, "visit_confirm_days": s.visit_confirm_days}


@router.get("/sim/sms-sim/inbox")
def sms_inbox(limit: int = 50) -> list[dict]:
    return store.list_deliveries(SMS, limit)


# --- kontakt a souhlas pacienta

PHONE = re.compile(r"^\+\d{9,15}$")


class ContactIn(BaseModel):
    phone: str
    consent: bool
    consent_by: str | None = None  # kdo souhlas zaznamenal (sestra, lékař, pacient na tabletu)


def _contact_view(patient_id: str) -> dict:
    c = store.get_contact(patient_id)
    return {"patient_id": patient_id, "has_contact": c is not None,
            "phone_masked": sms.mask_phone(c["phone"]) if c else None, "consent_at": c["consent_at"] if c else None}


@router.get("/patients/{patient_id}/contact")
def get_contact(patient_id: str) -> dict:
    return _contact_view(patient_id)


@router.put("/patients/{patient_id}/contact")
def put_contact(patient_id: str, body: ContactIn) -> dict:
    if not body.consent:
        raise HTTPException(422, "consent_required")  # bez souhlasu se telefon neukládá
    phone = body.phone.replace(" ", "")
    if not PHONE.match(phone):
        raise HTTPException(422, "invalid_phone")
    store.set_contact(patient_id, phone, body.consent_by)
    return _contact_view(patient_id)


@router.delete("/patients/{patient_id}/contact")
def delete_contact(patient_id: str) -> dict:
    store.delete_contact(patient_id)
    return _contact_view(patient_id)


# --- zprávy pro lékaře

@router.get("/staff/messages")
def staff_messages(unread: bool = False, limit: int = 50) -> list[dict]:
    rows = store.list_staff_messages(unread, max(1, min(limit, 200)))
    return [{**r, "read": r["read_at"] is not None} for r in rows]


@router.post("/staff/messages/{message_id}/read")
def staff_message_read(message_id: int) -> dict:
    store.mark_staff_message_read(message_id)
    return {"id": message_id, "read": True}
