"""E-mail pacientovi (docs/28 §F3). Poskytovatel v EMAIL_PROVIDER:

* ``log``      jen záznam (doručenky nis="email-log"), pro demo a vývoj, nic nikam neodchází.
* ``smtp``     SMTP server (SMTP_HOST/PORT/USER/PASSWORD, STARTTLS na 587).
* ``webhook``  HTTP brána: POST JSON {"to","from","subject","text"} s ``Authorization: Bearer <token>``.

Posílá se jen na ověřenou adresu (double opt-in), ne po odhlášení, jen pro zapnutou událost a nejvýš 1 e-mail
stejného druhu za 12 h (týdenní souhrn 7 dní).
Texty neobsahují zdravotní údaje ani jméno: jen „otevřete aplikaci“ a odkaz na odhlášení.
"""

from __future__ import annotations

import secrets
import smtplib
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage

import httpx

from app import store
from app.config import get_settings

LOG = "email-log"
VERIFY_HOURS = 48
MIN_GAP_HOURS = 12
WEEKLY_GAP_DAYS = 7
RETRIES = 3

# událost → (výchozí zapnuto, předmět, text); bez zdravotních údajů, číslic a zkratek
EVENTS: dict[str, tuple[bool, str, str]] = {
    "message": (True, "Odpověď ze spánkové ambulance", "Ve ClinicFlow máte odpověď ze spánkové ambulance."),
    "aids": (True, "Změna stavu žádosti", "Stav vaší žádosti o pomůcky se změnil. Podrobnosti najdete v aplikaci."),
    "visit": (True, "Blíží se kontrola", "Blíží se kontrola ve spánkové ambulanci, otevřete prosím aplikaci."),
    "questionnaire": (True, "Dotazník před kontrolou", "Vyplňte prosím krátký dotazník před kontrolou."),
    "non_use": (True, "Nové upozornění", "Máte v aplikaci ClinicFlow nové upozornění."),
    "weekly": (False, "Týdenní přehled", "Váš týdenní přehled je připravený v aplikaci, otevřete ji prosím."),
}
DEFAULT_PREFS = {k: v[0] for k, v in EVENTS.items()}


@dataclass
class EmailResult:
    status: str  # sent | skipped | failed
    reason: str = ""


def mask_email(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:1]}***@{domain}" if domain else "***"


def _base() -> str:
    return (get_settings().public_base_url or "").rstrip("/")


def _footer(patient_id: str) -> str:
    tok = secrets.token_urlsafe(18)
    store.add_email_token(tok, patient_id, "unsubscribe", None)
    return (f"\n\nOtevřít aplikaci: {_base()}/pacient/{store.get_or_create_app_token(patient_id)}"
            f"\nOdhlásit upozornění: {_base()}/pacient/email/odhlasit?k={tok}"
            "\n\nTento e-mail je automatický, neodpovídejte na něj. Při zhoršení zdraví volejte 155.")


def _send(to: str, subject: str, text: str) -> tuple[str, str | None]:
    """Vrátí (provider, chyba). Chybu zkusí RETRIES× (bez čekání: běží v obsluze požadavku / kontrole na pozadí)."""
    s = get_settings()
    err = None
    for _ in range(RETRIES):
        try:
            if s.email_provider == "smtp":
                msg = EmailMessage()
                msg["From"], msg["To"], msg["Subject"] = s.email_from, to, f"ClinicFlow: {subject}"
                msg.set_content(text)
                with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15) as smtp:
                    smtp.starttls()
                    if s.smtp_user:
                        smtp.login(s.smtp_user, s.smtp_password)
                    smtp.send_message(msg)
            elif s.email_provider == "webhook":
                r = httpx.post(s.email_webhook_url, timeout=10,
                               headers={"authorization": f"Bearer {s.email_webhook_token}"},
                               json={"to": to, "from": s.email_from, "subject": f"ClinicFlow: {subject}", "text": text})
                r.raise_for_status()
            else:
                store.add_delivery(LOG, None, "text/plain",
                                   f"E-mail → {mask_email(to)}: {subject}\n{text}", "delivered")
            return s.email_provider, None
        except (OSError, smtplib.SMTPException, httpx.HTTPError) as e:
            err = str(e)[:300]
    return s.email_provider, err


def send_verification(patient_id: str) -> EmailResult:
    e = store.get_email(patient_id)
    if not e:
        return EmailResult("skipped", "no_email")
    tok = secrets.token_urlsafe(18)
    exp = (datetime.now(UTC) + timedelta(hours=VERIFY_HOURS)).isoformat(timespec="seconds")
    store.add_email_token(tok, patient_id, "verify", exp)
    text = ("Dobrý den, potvrďte prosím, že chcete dostávat upozornění ze spánkové ambulance na tento e-mail:\n"
            f"{_base()}/pacient/email/overit?k={tok}\n\nOdkaz platí dva dny. Pokud jste o upozornění nežádal(a), "
            "e-mail ignorujte.")
    provider, err = _send(e["email"], "Potvrzení e-mailu", text)
    store.add_email_log(patient_id, "verify", "Potvrzení e-mailu", "failed" if err else "sent", provider, err, 1)
    return EmailResult("failed", err) if err else EmailResult("sent")


def notify(patient_id: str, kind: str) -> EmailResult:
    """Upozornění pacientovi e-mailem, pokud k tomu má ověřenou adresu a souhlas. Nikdy nevyhodí výjimku."""
    if kind not in EVENTS:
        return EmailResult("skipped", "unknown_kind")
    e = store.get_email(patient_id)
    if not e or not e["verified_at"]:
        return EmailResult("skipped", "not_verified")
    if e["unsubscribed_at"]:
        return EmailResult("skipped", "unsubscribed")
    if not {**DEFAULT_PREFS, **e["prefs"]}.get(kind):
        return EmailResult("skipped", "pref_off")
    last = store.last_email_sent(patient_id, kind)
    gap = timedelta(days=WEEKLY_GAP_DAYS) if kind == "weekly" else timedelta(hours=MIN_GAP_HOURS)
    if last and datetime.fromisoformat(last) > datetime.now(UTC) - gap:
        return EmailResult("skipped", "rate_limited")
    _, subject, text = EVENTS[kind]
    try:
        provider, err = _send(e["email"], subject, "Dobrý den,\n\n" + text + _footer(patient_id))
    except Exception as ex:  # noqa: BLE001 - e-mail nesmí shodit odpověď sestry ani kontrolu na pozadí
        provider, err = get_settings().email_provider, str(ex)[:300]
    store.add_email_log(patient_id, kind, subject, "failed" if err else "sent", provider, err, RETRIES if err else 1)
    return EmailResult("failed", err) if err else EmailResult("sent")


def dispatch_weekly() -> dict[str, int]:
    """Týdenní souhrn všem s ověřenou adresou a zapnutým `weekly` (nejvýš 1 za 7 dní, hlídá `notify`). Pro cron."""
    sent = skipped = 0
    for e in store.list_emails():
        if notify(e["patient_id"], "weekly").status == "sent":
            sent += 1
        else:
            skipped += 1
    return {"sent": sent, "skipped": skipped}


def consent_resource(patient_id: str, active: bool) -> dict:
    """FHIR Consent pro e-mailový kanál (adresa do FHIR nejde). Odvolání = status inactive."""
    now = datetime.now(UTC)
    return {"resourceType": "Consent", "id": f"{patient_id}-consent-email-{now:%Y%m%d%H%M%S}",
            "status": "active" if active else "inactive",
            "scope": {"coding": [{"system": "http://terminology.hl7.org/CodeSystem/consentscope",
                                  "code": "patient-privacy"}]},
            "category": [{"coding": [{"system": "http://loinc.org", "code": "59284-0", "display": "Consent Document"}],
                          "text": "Souhlas se zasíláním e-mailových upozornění"}],
            "patient": {"reference": f"Patient/{patient_id}"}, "dateTime": now.isoformat(timespec="seconds"),
            "performer": [{"reference": f"Patient/{patient_id}"}],
            "policyRule": {"text": "E-mailová upozornění ze spánkové ambulance (docs/28 §F3), odvolatelný souhlas"},
            "provision": {"type": "permit"},
            "extension": [{"url": "https://somnoflow.example.org/fhir/StructureDefinition/consent-channel",
                           "valueString": "email"}]}
