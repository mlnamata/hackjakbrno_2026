"""Odeslání SMS. Poskytovatel se volí v SMS_PROVIDER (docs/19):

* ``sim``      jen záznam do logu (doručenky nis="sms-sim"), pro demo a vývoj, nic nikam neodchází.
* ``webhook``  HTTP brána: POST JSON {"to","from","text","reference"} s hlavičkou ``Authorization: Bearer <token>``.
               Jakýkoli 2xx = přijato. Hodí se pro SMS bránu nemocnice nebo tenký adaptér na GoSMS, Twilio apod.
"""

from __future__ import annotations

from dataclasses import dataclass

import httpx

from app import store
from app.config import get_settings

SIM = "sms-sim"


@dataclass
class SmsResult:
    status: str  # delivered | failed | no_contact
    provider: str
    detail: str = ""

    @property
    def ok(self) -> bool:
        return self.status == "delivered"


def mask_phone(phone: str) -> str:
    return f"{phone[:4]} *** *** {phone[-3:]}" if len(phone) >= 8 else "***"


def send_to_patient(patient_id: str, label: str, text: str, reference: str) -> SmsResult:
    """SMS pacientovi. V režimu webhook jen s telefonem a souhlasem (patient_contacts), v sim vždy."""
    s = get_settings()
    if s.sms_provider == "webhook":
        contact = store.get_contact(patient_id)
        if not contact:
            return SmsResult("no_contact", "webhook", "pacient nemá uložený telefon se souhlasem")
        return _webhook(contact["phone"], text, reference, patient_id, label)
    store.add_delivery(SIM, patient_id, "text/plain", f"SMS → {label}: {text}", "delivered")
    return SmsResult("delivered", "sim", "simulace, nic neodešlo")


def send_to_doctor(text: str, reference: str) -> SmsResult | None:
    """Volitelná SMS lékaři (DOCTOR_NOTIFY_PHONE). Bez nastaveného čísla se neposílá nic."""
    s = get_settings()
    if not s.doctor_notify_phone:
        return None
    if s.sms_provider == "webhook":
        return _webhook(s.doctor_notify_phone, text, reference, None, "lékař")
    store.add_delivery(SIM, None, "text/plain", f"SMS → lékař ({mask_phone(s.doctor_notify_phone)}): {text}",
                       "delivered")
    return SmsResult("delivered", "sim", "simulace")


def _webhook(to: str, text: str, reference: str, patient_id: str | None, label: str) -> SmsResult:
    s = get_settings()
    if not s.sms_webhook_url:
        return SmsResult("failed", "webhook", "SMS_WEBHOOK_URL není nastaveno")
    headers = {"Authorization": f"Bearer {s.sms_webhook_token}"} if s.sms_webhook_token else {}
    try:
        body = {"to": to, "from": s.sms_sender, "text": text, "reference": reference}
        r = httpx.post(s.sms_webhook_url, json=body, headers=headers, timeout=10.0)
        r.raise_for_status()
    except httpx.HTTPError as e:
        store.add_delivery("sms-webhook", patient_id, "text/plain", f"SMS → {label} SELHALO: {str(e)[:200]}",
                           "failed")
        return SmsResult("failed", "webhook", str(e)[:200])
    store.add_delivery("sms-webhook", patient_id, "text/plain", f"SMS → {label} ({mask_phone(to)}): {text}",
                       "delivered")
    return SmsResult("delivered", "webhook", f"HTTP {r.status_code}")
