"""Tabletový dotazník (kiosk) a pacientská aplikace (docs/04 §5.2).

- Personál: POST /kiosk/sessions → QR s jednorázovým tokenem (platnost KIOSK_TTL_MIN), vede na /dotaznik/{token}.
- Tablet: GET /kiosk/sessions/{token} (pseudonym + Questionnaire), POST …/submit (jednou).
- Token `demo` platí vždy a neomezeně (porota přes QR na slidu) → demo pacient S900.
- Pacientská aplikace: GET /patient-app/{token}/summary a /notifications; token `demo-<Sxxx>` nebo vytvořený
  přes POST /patient-app/tokens.
"""

from __future__ import annotations

import json
import re
import secrets
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store
from app.config import get_settings
from app.domain import ess
from app.fhir import codes as c
from app.fhir.client import FhirClient, FhirError
from app.fhir.resources import anthro_resources, body_vitals_resources, ess_bundle_resources, ts_id
from app.routers import questionnaires
from app.services import datastore
from app.services.patient_view import PatientView, comp

router = APIRouter(tags=["kiosk"])

KIOSK_TTL_MIN = 120
QUESTIONNAIRE = json.loads((Path(__file__).resolve().parents[1] / "fhir/questionnaire_ess_cz.json").read_text("utf-8"))
DEMO_PATIENT = {
    "resourceType": "Patient",
    "id": "S900",
    "identifier": [{"system": c.SID_PSEUDONYM, "value": "S900"}],
    "gender": "unknown",
    "meta": {"tag": [{"system": "https://somnoflow.example.org/fhir/tag", "code": "demo"}]},
}


def _now() -> datetime:
    return datetime.now(UTC)


def _display(pid: str) -> str:
    try:
        data = datastore.snapshot()
    except Exception:  # FHIR nedostupný: tablet musí fungovat i tak
        return pid
    if pid not in data:
        return f"{pid} · demo" if pid == "S900" else pid
    return PatientView(data[pid], datastore.demo_today(data)).display


class SessionIn(BaseModel):
    patient_id: str = Field(pattern=r"^S\d{3,4}$")
    # varianta dotazníku (routers/questionnaires.py); „ess“ = původní vstupní dotazník
    questionnaire: str = Field(default="ess", pattern=r"^[a-z0-9-]{1,40}$")
    device: str | None = Field(default=None, max_length=60)  # štítek tabletu/pobočky, jen pro přehled


@router.post("/kiosk/sessions")
def create_session(body: SessionIn) -> dict:
    if not questionnaires.exists(body.questionnaire):
        raise HTTPException(422, "unknown_questionnaire")
    token = secrets.token_urlsafe(9)
    expires = (_now() + timedelta(minutes=KIOSK_TTL_MIN)).isoformat(timespec="seconds")
    store.create_kiosk_session(token, body.patient_id, expires, body.device, body.questionnaire)
    return {"token": token, "url": f"/dotaznik/{token}", "expires_at": expires,
            "patient_display": _display(body.patient_id)}


def _session_patient(token: str, consume: bool = False) -> str:
    if token == "demo":
        return DEMO_PATIENT["id"]
    s = store.get_kiosk_session(token)
    if not s:
        raise HTTPException(404, "unknown_token")
    if s["used_at"]:
        raise HTTPException(410, "token_used")
    if s["expires_at"] and datetime.fromisoformat(s["expires_at"]) < _now():
        raise HTTPException(410, "token_expired")
    if consume and not store.use_kiosk_session(token):
        raise HTTPException(410, "token_used")
    return s["patient_id"]


ANTHRO_MAX_AGE_DAYS = 365  # výška a váha starší než rok se ptáme znovu


def missing_data(pid: str) -> list[str]:
    """Co důležitého v systému o pacientovi chybí, aby se na to dotazník zeptal (požadavek ambulance):
    `body` = výška a váha nejsou nebo jsou starší než rok, `neck` = obvod krku, `phone` = telefon se souhlasem
    pro upozornění, `driving` = řízení vozidla (pravidlo driving_risk)."""
    out: list[str] = []
    try:
        data = datastore.snapshot()
        v = PatientView(data[pid], datastore.demo_today(data)) if pid in data else None
    except Exception:  # FHIR nedostupný: radši se zeptat na vše, než nic
        v = None
    anthro = (v.detail().get("anthropometry") or {}) if v else {}
    when = anthro.get("date")
    if not anthro.get("height_cm") or not anthro.get("weight_kg") or not when or \
            (v and (v.today - date.fromisoformat(when)).days > ANTHRO_MAX_AGE_DAYS):
        out.append("body")
    if not anthro.get("neck_cm"):
        out.append("neck")
    try:
        contact, driving = store.get_contact(pid), store.get_attr(pid, "driving")
    except HTTPException:  # FHIR nedostupný: tablet se raději zeptá (D-09)
        contact, driving = None, None
    if not contact:
        out.append("phone")
    if (driving or "unknown") == "unknown":
        out.append("driving")
    return out


@router.get("/kiosk/sessions/{token}")
def get_session(token: str) -> dict:
    pid = _session_patient(token)
    s = store.get_kiosk_session(token) if token != "demo" else None
    return {"patient_display": _display(pid), "questionnaire": QUESTIONNAIRE,
            "template": questionnaires.get_template(s.get("questionnaire") if s else None),
            "expires_at": s["expires_at"] if s else None, "missing": missing_data(pid)}


class SubmitIn(BaseModel):
    answers: dict[str, int] = Field(default_factory=dict)  # ESS (jen když ho varianta dotazníku má)
    custom: dict[str, bool | int | float | str] = Field(default_factory=dict, max_length=30)  # vlastní otázky
    height_cm: float | None = Field(default=None, ge=50, le=250)
    weight_kg: float | None = Field(default=None, ge=20, le=350)
    weight_method: Literal["measured", "reported"] = "reported"
    neck_cm: float | None = Field(default=None, ge=20, le=80)
    waist_cm: float | None = Field(default=None, ge=40, le=250)
    hip_cm: float | None = Field(default=None, ge=40, le=250)
    bp_sys: int | None = Field(default=None, ge=60, le=260)
    bp_dia: int | None = Field(default=None, ge=30, le=160)
    heart_rate: int | None = Field(default=None, ge=30, le=220)
    # doplnění chybějících údajů (missing_data): telefon jen se souhlasem pacienta, řízení vozidla
    phone: str | None = Field(default=None, max_length=20)
    sms_consent: bool = False
    driving: Literal["none", "b", "professional"] | None = None


def sms_consent_resource(patient_id: str, now) -> dict:
    """Souhlas pacienta se SMS upozorněními na tabletu (docs/19). Telefonní číslo se do FHIR neukládá, jen souhlas."""
    stamp = now.strftime("%Y%m%d%H%M%S")
    return {"resourceType": "Consent", "id": f"{patient_id}-consent-sms-{stamp}", "status": "active",
            "scope": {"coding": [{"system": "http://terminology.hl7.org/CodeSystem/consentscope",
                                  "code": "patient-privacy"}]},
            "category": [{"coding": [{"system": "http://loinc.org", "code": "59284-0", "display": "Consent Document"}],
                          "text": "Souhlas se zasíláním SMS upozornění"}],
            "patient": {"reference": f"Patient/{patient_id}"}, "dateTime": now.isoformat(timespec="seconds"),
            "performer": [{"reference": f"Patient/{patient_id}"}],
            "policyRule": {"text": "SMS upozornění ze spánkové ambulance (docs/19), odvolatelný souhlas"},
            "provision": {"type": "permit", "purpose": [{"system": "http://terminology.hl7.org/CodeSystem/v3-ActReason",
                                                         "code": "PATRQT", "display": "patient requested"}]},
            "extension": [{"url": "https://somnoflow.example.org/fhir/StructureDefinition/consent-channel",
                           "valueString": "sms"},
                          {"url": "https://somnoflow.example.org/fhir/StructureDefinition/consent-given-on",
                           "valueString": "tablet pacienta"}]}


def _known_height(patient_id: str) -> float | None:
    """Poslední zaznamenaná výška pacienta (pro poměr pas/výška, když ji pacient na tabletu nezadal)."""
    try:
        res = datastore.snapshot().get(patient_id, {})
    except Exception:  # noqa: BLE001 - FHIR nedostupný: poměr pas/výška prostě nebude
        return None
    def is_height(o: dict) -> bool:
        return o.get("code", {}).get("coding", [{}])[0].get("code") == "8302-2" and "valueQuantity" in o

    obs = sorted(filter(is_height, res.get("Observation", [])), key=lambda o: o.get("effectiveDateTime", ""))
    return obs[-1]["valueQuantity"]["value"] if obs else None


@router.post("/kiosk/sessions/{token}/submit")
def submit(token: str, body: SubmitIn) -> dict:
    s = store.get_kiosk_session(token) if token != "demo" else None
    tpl = questionnaires.get_template(s.get("questionnaire") if s else None)
    try:
        result = ess.score(body.answers) if tpl["ess"] else None
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    custom = questionnaires.check_answers(tpl, body.custom)
    phone = (body.phone or "").replace(" ", "") or None
    if phone and not re.match(r"^\+?\d{9,15}$", phone):
        raise HTTPException(422, "invalid_phone")
    if phone and not phone.startswith("+"):
        phone = "+420" + phone[-9:]
    if (body.bp_sys is None) != (body.bp_dia is None):
        raise HTTPException(422, "Krevní tlak: zadejte systolický i diastolický")
    if body.bp_sys is not None and body.bp_dia is not None and body.bp_sys <= body.bp_dia:
        raise HTTPException(422, "Krevní tlak: systolický musí být vyšší než diastolický")
    patient_id = _session_patient(token, consume=True)  # spotřebuje token až po validních odpovědích
    bmi_value = ess.bmi(body.height_cm, body.weight_kg)
    now = _now()
    sid, when = ts_id(now), now.isoformat(timespec="seconds")
    if result:
        resources = ess_bundle_resources(patient_id, body.answers, result, body.height_cm, body.weight_kg,
                                         body.weight_method, bmi_value, now=now)
    else:
        resources = anthro_resources(patient_id, sid, when, body.height_cm, body.weight_kg, body.weight_method,
                                     bmi_value)
    if custom:  # vlastní otázky varianty: QuestionnaireResponse s textem otázek
        resources.append(questionnaires.response_resource(tpl, patient_id, custom, sid, when))
    if body.neck_cm:
        resources.append({
            "resourceType": "Observation", "id": f"{patient_id}-neck-{sid}",
            "status": "final", "category": [{"coding": [{"system": c.OBS_CAT, "code": "exam"}]}],
            "code": {"coding": [{"system": c.CS_SLEEP, "code": "neck-circ", "display": "Obvod krku"},
                                c.coding(c.LOINC_ALIAS["neck-circ"])], "text": "Obvod krku"},
            "subject": {"reference": f"Patient/{patient_id}"}, "effectiveDateTime": now.isoformat(timespec="seconds"),
            "valueQuantity": {"value": body.neck_cm, "unit": "cm", "system": c.UCUM, "code": "cm"}})
    height = body.height_cm or _known_height(patient_id)  # pas/výška i bez nově zadané výšky
    resources += body_vitals_resources(patient_id, sid, now.isoformat(timespec="seconds"), waist_cm=body.waist_cm,
                                       hip_cm=body.hip_cm, height_cm=height, bp_sys=body.bp_sys, bp_dia=body.bp_dia,
                                       heart_rate=body.heart_rate)
    if phone and body.sms_consent:  # souhlas pacienta se zapisuje jako FHIR Consent (telefon do FHIR nejde)
        resources.append(sms_consent_resource(patient_id, now))
    bundle = ([DEMO_PATIENT] if patient_id == DEMO_PATIENT["id"] else []) + resources
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction(bundle)
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox (dosype ho health), chyby v kódu nepolykáme
        store.add_outbox("fhir-transaction", bundle, error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    store.add_kiosk_submission(token, patient_id, result.total if result else None,
                               result.label if result else tpl["name"], bmi_value, stored, title=tpl["name"])
    store.tablet_session_done(token, result.total if result else None)  # stav tabletu „hotovo“ (#65)
    if phone and body.sms_consent:  # bez souhlasu se telefon neukládá (docs/19)
        store.set_contact(patient_id, phone, "pacient na tabletu")
    if body.driving:
        store.set_attr(patient_id, "driving", body.driving)
    return {
        "questionnaire": tpl["name"],
        "ess_total": result.total if result else None,
        "interpretation": {"code": result.code, "label": result.label} if result else None,
        "bmi": bmi_value,
        "waist_hip_ratio": ess.waist_hip_ratio(body.waist_cm, body.hip_cm),
        "waist_height_ratio": ess.waist_height_ratio(body.waist_cm, height),
        "stored": stored,
        "fhir_ids": [f"{r['resourceType']}/{r['id']}" for r in resources],
    }


@router.get("/kiosk/submissions")
def recent_submissions(limit: int = 20) -> list[dict]:
    """Naposledy odeslané dotazníky z tabletů a telefonů (nejnovější první)."""
    rows = store.list_kiosk_submissions(max(1, min(limit, 100)))
    return [{"id": r["id"], "patient_id": r["patient_id"], "patient_display": _display(r["patient_id"]),
             "submitted_at": r["submitted_at"], "device": r["device"], "ess_total": r["ess_total"],
             "label": r["label"], "bmi": r["bmi"], "stored": r["stored"], "title": r.get("title")} for r in rows]


# --- režim tablet: tablet se pojmenuje a čeká, personál mu jedním klikem pošle dotazník

TABLET_FORGET_S = 24 * 3600
TABLET_DONE_S = 30 * 60  # stav „hotovo“ ukazujeme 30 minut
TABLET_ONLINE_S = 20  # tablet se hlásí každé 3 s; déle bez hlášení = nedostupný


class TabletIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    id: str | None = Field(default=None, max_length=40)


@router.post("/kiosk/tablets/register")
def register_tablet(body: TabletIn) -> dict:
    """Tablet vstoupí do režimu tablet. Vrací tajné `id`, které si pamatuje (bez něj nelze přebírat relace)."""
    name = " ".join(body.name.split())
    if not name:
        raise HTTPException(422, "empty_name")
    # stejný název = stejný tablet (po novém přihlášení se nezakládá duplicita)
    same = next((t["id"] for t in store.list_tablets() if t["name"].casefold() == name.casefold()), None)
    tid = body.id if body.id and store.get_tablet(body.id) else same or secrets.token_urlsafe(12)
    store.register_tablet(tid, name)
    return {"id": tid, "name": name}


@router.post("/kiosk/tablets/{tablet_id}/poll")
def poll_tablet(tablet_id: str) -> dict:
    """Hlášení tabletu (každé 3 s). Když mu personál poslal dotazník, vrátí ho jednou: `{session: {token, url}}`."""
    token = store.poll_tablet(tablet_id)
    if token is None:
        raise HTTPException(404, "unknown_tablet")  # tablet se znovu zaregistruje
    if token == "demo":
        return {"session": {"token": token, "url": "/dotaznik/demo"}}
    if token:
        s = store.get_kiosk_session(token)
        if s and not s["used_at"] and (not s["expires_at"] or datetime.fromisoformat(s["expires_at"]) >= _now()):
            return {"session": {"token": token, "url": f"/dotaznik/{token}"}}
    return {"session": None}


@router.delete("/kiosk/tablets/{tablet_id}")
def delete_tablet(tablet_id: str) -> dict:
    store.delete_tablet(tablet_id)
    return {"deleted": True}


@router.get("/kiosk/tablets")
def list_tablets() -> list[dict]:
    """Tablety v režimu tablet pro výběr personálem (id je tajné, proto jen tady a jen pro přihlášený personál)."""
    out = []
    for t in store.list_tablets():
        age = (_now() - datetime.fromisoformat(t["last_seen"])).total_seconds()
        if age > TABLET_FORGET_S:  # dávno neviděný tablet se z nabídky sám ztratí
            store.delete_tablet(t["id"])
            continue
        state = t.get("state")
        if state in ("done", "cancelled") and t.get("state_at") and \
                (_now() - datetime.fromisoformat(t["state_at"])).total_seconds() > TABLET_DONE_S:
            state = None  # „hotovo“ / „zrušeno“ po čase zmizí, tablet je zase volný
        pid = t.get("current_patient")
        out.append({"id": t["id"], "name": t["name"], "online": age <= TABLET_ONLINE_S,
                    "waiting": bool(t["pending_token"]), "last_seen": t["last_seen"],
                    # stav v reálném čase (#65): sent = odesláno, čeká na převzetí; filling = pacient vyplňuje;
                    # done = odesláno pacientem; cancelled = zrušeno personálem; None = volný
                    "state": state, "state_at": t.get("state_at") if state else None,
                    "patient_display": _display(pid) if state and pid else None,
                    "ess_total": t.get("last_total") if state == "done" else None})
    return out


@router.delete("/kiosk/tablets/{tablet_id}/session")
def cancel_on_tablet(tablet_id: str) -> dict:
    """Zrušení omylem odeslaného dotazníku (jiný pacient, jiný tablet). Odpovědi z této relace už server nepřijme."""
    if not store.get_tablet(tablet_id):
        raise HTTPException(404, "unknown_tablet")
    token = store.cancel_tablet_session(tablet_id)
    if not token:
        raise HTTPException(409, "nothing_to_cancel")
    return {"cancelled": True}


class OpenIn(BaseModel):
    patient_id: str = Field(pattern=r"^(S\d{3,4}|demo)$")  # „demo“ = relace pro porotu (pacient S900)
    questionnaire: str = Field(default="ess", pattern=r"^[a-z0-9-]{1,40}$")


@router.post("/kiosk/tablets/{tablet_id}/open")
def open_on_tablet(tablet_id: str, body: OpenIn) -> dict:
    """Personál vybere tablet: vytvoří se relace ESS a tablet si ji převezme při příštím hlášení."""
    t = store.get_tablet(tablet_id)
    if not t:
        raise HTTPException(404, "unknown_tablet")
    if (_now() - datetime.fromisoformat(t["last_seen"])).total_seconds() > TABLET_ONLINE_S:
        raise HTTPException(409, "tablet_offline")
    if body.patient_id == "demo":
        token, display = "demo", "Demo relace pro porotu (pacient S900)"
    else:
        s = create_session(SessionIn(patient_id=body.patient_id, device=t["name"], questionnaire=body.questionnaire))
        token, display = s["token"], s["patient_display"]
    store.assign_tablet(tablet_id, token, "S900" if body.patient_id == "demo" else body.patient_id)
    return {"tablet": t["name"], "token": token, "patient_display": display}


# --- pacientská aplikace

class AppTokenIn(BaseModel):
    patient_id: str = Field(pattern=r"^S\d{3,4}$")


@router.post("/patient-app/tokens")
def create_app_token(body: AppTokenIn) -> dict:
    token = secrets.token_urlsafe(12)
    store.create_app_token(token, body.patient_id)
    return {"token": token, "url": f"/pacient/{token}"}


def _app_view(token: str) -> PatientView:
    if token.startswith("demo-") and not get_settings().demo_app_tokens:
        raise HTTPException(404, "unknown_token")  # v provozu se ukázkové odkazy nedají uhodnout
    pid = token.removeprefix("demo-") if token.startswith("demo-") else store.app_token_patient(token)
    data = datastore.snapshot()
    if not pid or pid not in data:
        raise HTTPException(404, "unknown_token")
    return PatientView(data[pid], datastore.demo_today(data))


NON_USE_TEXT = ("Přístroj jste {n} noci po sobě používal(a) méně než 4 hodiny. Pokud máte potíže s maskou nebo "
                "tlakem, ozvěte se prosím spánkové ambulanci.")


def days_cs(d: int) -> str:
    return "dnes" if d == 0 else "zítra" if d == 1 else f"za {d} dny"


COMPONENT_LABEL = {"maska": "maska", "filtry": "filtry", "hadice": "hadice", "zvlhcovac": "zvlhčovač"}


def _notifications(v: PatientView) -> list[dict]:
    out = []
    for cm in v.r.get("Communication", []):
        text = (cm.get("payload") or [{}])[0].get("contentString", "")
        text = text.removeprefix("SomnoFlow: ").removeprefix("SomnoFlow:").strip()  # odesílatel SMS v aplikaci nepatří
        out.append({"id": cm["id"], "created_at": cm.get("sent"), "kind": "non_use" if "nepoužíval" in text or
                    "méně než 4" in text else "info", "title": "Zpráva ze spánkové ambulance", "text": text,
                    "read": False})
    for a in v.alerts():
        if a["code"] == "non_use" and not any(n["kind"] == "non_use" for n in out):
            n = len(a["evidence"].get("nights", {})) or 3
            out.append({"id": f"{v.id}-notif-live-{v.today.strftime('%Y%m%d')}", "created_at": a["created_at"],
                        "kind": "non_use", "title": "Přístroj jste nepoužíval(a)", "text": NON_USE_TEXT.format(n=n),
                        "read": False})
        if a["code"] == "visit_due":
            out.append({"id": f"{v.id}-notif-visit", "created_at": a["created_at"], "kind": "visit",
                        "title": "Blíží se kontrola", "text": a["text"], "read": False})
    since_aids = (datetime.now(UTC) - timedelta(days=14)).isoformat(timespec="seconds")
    for rq in store.list_component_requests(v.id, limit=10):  # pomůcky připravené / nelze vyřídit (#69)
        if rq["status"] in ("ready", "rejected") and rq["updated_at"] >= since_aids:
            what = ", ".join(COMPONENT_LABEL.get(c, c) for c in rq["components"])
            ok = rq["status"] == "ready"
            out.append({"id": f"{v.id}-notif-aids-{rq['id']}-{rq['status']}", "created_at": rq["updated_at"],
                        "kind": "aids",
                        "title": "Pomůcky jsou připravené" if ok else "Žádost o pomůcky nelze vyřídit",
                        "text": (f"Vaše pomůcky ({what}) si můžete vyzvednout ve spánkové ambulanci." if ok else
                                 f"Žádost o pomůcky ({what}) se nepodařilo vyřídit." +
                                 (f" Důvod: {rq['status_reason']}" if rq.get("status_reason") else "")), "read": False})
    for t in store.list_threads(v.id):  # nepřečtená odpověď ambulance na zprávu pacienta (docs/28 §F2)
        if t["unread_patient"] and t["last"]:
            out.append({"id": f"{v.id}-notif-msg-{t['id']}-{t['updated_at']}", "created_at": t["updated_at"],
                        "kind": "message", "title": "Zpráva ze spánkové ambulance" if t["topic"] == "zadost"
                        else "Odpověď ze spánkové ambulance",
                        "text": "Ambulance vám poslala zprávu. Otevřete Zprávy." if t["topic"] == "zadost"
                        else "Na vaši zprávu přišla odpověď. Otevřete Zprávy.", "thread_id": t["id"],
                        "read": False})
    nv = v.next_visit()
    if nv:
        days = (date.fromisoformat(nv) - v.today).days
        since = (datetime.now(UTC) - timedelta(days=8)).isoformat(timespec="seconds")
        if 0 <= days <= get_settings().precheck_notify_days and not store.latest_precheck(v.id, since):
            out.append({"id": f"{v.id}-notif-precheck-{nv}", "created_at": f"{v.today.isoformat()}T08:00:00+00:00",
                        "kind": "questionnaire", "title": "Dotazník před kontrolou",
                        "text": f"Kontrola ve spánkové ambulanci je {days_cs(days)}. Vyplňte prosím krátký dotazník "
                                "(asi 2 minuty), ušetříte čas při kontrole.", "read": False})
    for n in out:
        if n["kind"] == "non_use":
            n["title"] = "Přístroj jste nepoužíval(a)"
    out.sort(key=lambda n: n["created_at"] or "", reverse=True)
    # o nepoužívání jen nejnovější zpráva: starší SMS („19 nocí“ a „2 noci“ vedle sebe) by si odporovaly
    first = next((i for i, n in enumerate(out) if n["kind"] == "non_use"), None)
    return [n for i, n in enumerate(out) if n["kind"] != "non_use" or i == first]


@router.get("/patient-app/{token}/summary")
def app_summary(token: str) -> dict:
    v = _app_view(token)
    last = v.nights[-1] if v.nights else None
    s7, s30 = v.pap_summary(7), v.pap_summary(30)
    usage = comp(last, "pap-usage") if last else None
    return {"patient_display": v.display,
            "last_night": {"date": last["effectiveDateTime"][:10], "usage_h": usage, "ok": bool(usage and usage >= 4)}
            if last else None,
            "adherence_7d": s7["pct_ge4h"] if s7 else None, "adherence_30d": s30["pct_ge4h"] if s30 else None,
            "next_visit": v.next_visit(), "notifications": _notifications(v)}


@router.get("/patient-app/{token}/notifications")
def app_notifications(token: str) -> list[dict]:
    return _notifications(_app_view(token))


@router.post("/patient-app/{token}/ess-session")
def app_ess_session(token: str) -> dict:
    """Dotazník ESS před kontrolou z pacientské aplikace: jednorázová relace pro pacienta, kterému patří token
    aplikace (odpovědi se zapíšou k němu, ne k demo pacientovi)."""
    v = _app_view(token)
    s = create_session(SessionIn(patient_id=v.id, device="Aplikace pacienta"))
    return {"token": s["token"], "url": s["url"], "expires_at": s["expires_at"]}
