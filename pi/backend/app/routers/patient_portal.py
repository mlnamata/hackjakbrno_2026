"""Mobilní aplikace pacienta (#64): moje hodnoty a žádosti o pomůcky u sestry.

Přístup pacienta tokenem aplikace (`/patient-app/{token}/…`, stejně jako summary). Sestra žádosti vidí a vyřizuje
přes `/component-requests` (jen přihlášený personál). Nárok na komponenty počítá deterministický kód
(`app/domain/sleep.py`); pacient smí požádat i bez nároku (rozbitá maska), sestra pak vidí, že nárok ještě nevznikl.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store
from app.config import get_settings
from app.domain import alerts as rules
from app.domain import mpi
from app.domain.sleep import SICK_MAX_BACKDATE_DAYS, SICK_MAX_NIGHTS_PER_EPISODE
from app.fhir import codes as c
from app.routers.kiosk import _app_view, _display
from app.routers.precheck import COMPONENTS
from app.services import datastore, order_history, sms
from app.services import email as mail
from app.services.patient_view import DIARY_LABEL, PatientView

router = APIRouter(tags=["patient-portal"])

STATUS_LABEL = {"open": "odesláno sestře", "ready": "připraveno k vyzvednutí", "done": "vyřízeno",
                "rejected": "nelze vyřídit, ozveme se"}


# --- přihlášení pacienta přes Identitu občana (NIA), zatím simulace

NIA_MEANS = {"eobcanka": "eObčanka", "mobilni-klic": "Mobilní klíč eGovernmentu", "bankid": "Bankovní identita"}


class NiaLoginIn(BaseModel):
    means: Literal["eobcanka", "mobilni-klic", "bankid"]
    rc: str = Field(min_length=9, max_length=12)  # simulace: NIA by vrátila ověřenou identitu (RČ) sama


@router.post("/patient-app/nia/login")
def nia_login(body: NiaLoginIn) -> dict:
    """Simulované přihlášení přes Identitu občana: NIA vrátí ověřené RČ, MPI najde pacienta centra a pacient
    dostane svůj odkaz do aplikace (stejný jako z QR kódu). Pacienta mimo spánkové centrum nepřihlásí."""
    if not get_settings().nia_simulation:
        raise HTTPException(503, "nia_not_configured")
    rc = mpi.normalize_rc(body.rc)
    if not rc:
        raise HTTPException(422, "invalid_rc")
    data = datastore.snapshot()
    pid = next((p for p, res in data.items() for i in res["Patient"][0].get("identifier", [])
                if i.get("system") == c.RCIS and i.get("value") == rc), None)
    if not pid:
        raise HTTPException(404, "not_a_patient")
    token = store.get_or_create_app_token(pid)
    return {"token": token, "url": f"/pacient/{token}", "means": NIA_MEANS[body.means],
            "patient_display": PatientView(data[pid], datastore.demo_today(data)).display}


@router.get("/patient-app/{token}/values")
def my_values(token: str) -> dict:
    """Hodnoty pro laika: noci za 30 dní, souhrn, ESS a BMI v čase, cíle z pravidel varování (docs/05 §4)."""
    v = _app_view(token)
    obs = v.observations(["ess-total", "bmi"])
    d = v.detail()
    dev = d.get("device")
    return {
        "patient_display": v.display,
        "device": {"model": f"{dev['manufacturer']} {dev['model']}".strip(), "mode": dev["mode"]} if dev else None,
        "nights": v.nightly(30),
        "summary_30d": v.pap_summary(30),
        "ess": [{"date": o["date"], "value": o["value"]} for o in obs["ess-total"]],
        "bmi": [{"date": o["date"], "value": o["value"]} for o in obs["bmi"]],
        "targets": {"usage_h": 4, "adherence_pct": rules.LOW_ADHERENCE_PCT, "ahi_max": rules.RESIDUAL_AHI,
                    "leak_p95_max": rules.LEAK_P95_RESMED, "ess_normal_max": 10},
    }


def last_prescribed(pid: str) -> dict[str, dict]:
    """Poslední předpis každé komponenty: z poukazů a objednávek (order_history) a z katalogu pomůcek (výrobek).
    {"maska": {"date", "size", "product", "number"}}. Novější záznam vyhrává, výrobek se doplní z katalogu."""
    out: dict[str, dict] = {}
    for code, ev in order_history.last_by_item(pid).items():
        out[code] = {"date": ev["date"], "size": ev.get("size"), "product": None, "number": ev.get("number")}
    for pr in store.list_prescriptions(pid, limit=50):  # katalog: nejnovější první
        for it in pr["items"]:
            code = it.get("category")
            if code not in COMPONENTS:
                continue
            day = pr["created_at"][:10]
            cur = out.get(code)
            if not cur or day >= cur["date"]:
                out[code] = {"date": day, "size": it.get("size"), "product": it.get("name"), "number": None}
            elif cur and not cur.get("product"):
                cur["product"] = it.get("name")
    return out


def _components(token: str) -> tuple[str, list[dict]]:
    v = _app_view(token)
    ent = v.detail().get("entitlements") or {}
    last = last_prescribed(v.id)
    return v.id, [{"code": k, "label": lbl, "entitled_now": bool(ent.get(k, {}).get("entitled_now")),
                   "due": ent.get(k, {}).get("due"), "last": last.get(k),
                   # nabídka podle posledních předpisů: s nárokem a s předpisem = navrženo k objednání znovu
                   "suggested": bool(ent.get(k, {}).get("entitled_now")) and k in last}
                  for k, lbl in COMPONENTS.items()]


def _req_out(r: dict) -> dict:
    return {"id": r["id"], "created_at": r["created_at"], "updated_at": r["updated_at"],
            "components": r["components"], "labels": [COMPONENTS.get(c, c) for c in r["components"]],
            "note": r["note"], "status": r["status"], "status_label": STATUS_LABEL.get(r["status"], r["status"]),
            "reason": r.get("status_reason"), "details": r.get("details") or {}}


@router.get("/patient-app/{token}/components")
def my_components(token: str) -> dict:
    pid, comps = _components(token)
    return {"components": comps, "requests": [_req_out(r) for r in store.list_component_requests(pid, limit=10)]}


class RequestIn(BaseModel):
    components: list[str] = Field(min_length=1)
    note: str | None = Field(default=None, max_length=300)
    # položky, u kterých pacient chce jinou velikost nebo typ než minule (jinak „stejné jako minule“)
    change: list[str] = Field(default_factory=list)


@router.post("/patient-app/{token}/component-requests")
def request_components(token: str, body: RequestIn) -> dict:
    pid, _ = _components(token)
    bad = [c for c in body.components if c not in COMPONENTS]
    if bad:
        raise HTTPException(422, f"invalid_choice: {', '.join(bad)}")
    last = last_prescribed(pid)
    details = {c: {"same_as_last": c in last and c not in body.change, "last": last.get(c)}
               for c in sorted(set(body.components))}
    rid = store.add_component_request(pid, sorted(set(body.components)), (body.note or "").strip() or None, details)
    return _req_out(next(r for r in store.list_component_requests(pid, limit=1) if r["id"] == rid))


# --- deník pacienta: stavy, které si pacient zapisuje sám (nemoc, špatný spánek, potíže s maskou…)

class DiaryIn(BaseModel):
    kind: Literal["nemoc", "spatny_spanek", "maska", "cesta", "jine"]
    date_from: date
    date_to: date | None = None
    note: str | None = Field(default=None, max_length=300)


def _diary_out(d: dict) -> dict:
    return {"id": d["id"], "kind": d["kind"], "label": DIARY_LABEL.get(d["kind"], d["kind"]),
            "date_from": d["date_from"], "date_to": d["date_to"], "note": d["note"], "created_at": d["created_at"]}


@router.get("/patient-app/{token}/diary")
def my_diary(token: str) -> list[dict]:
    return [_diary_out(d) for d in store.list_diary(_app_view(token).id)]


@router.post("/patient-app/{token}/diary")
def add_to_diary(token: str, body: DiaryIn) -> dict:
    v = _app_view(token)
    if body.date_to and body.date_to < body.date_from:
        raise HTTPException(422, "date_to_before_from")
    now = max(v.today, date.today())  # „den dema“ může být dřív než dnešek
    if body.date_from > now + timedelta(days=1):
        raise HTTPException(422, "future_date")
    if body.kind == "nemoc" and body.date_from < min(v.today, date.today()) - timedelta(days=SICK_MAX_BACKDATE_DAYS):
        raise HTTPException(422, "too_far_back")  # nemoc jde zapsat nejvýš 7 dní zpětně (docs/28 §F4)
    rid = store.add_diary(v.id, body.kind, body.date_from.isoformat(),
                          body.date_to.isoformat() if body.date_to else None, (body.note or "").strip() or None)
    return _diary_out(next(d for d in store.list_diary(v.id) if d["id"] == rid))


@router.delete("/patient-app/{token}/diary/{entry_id}")
def delete_from_diary(token: str, entry_id: int) -> dict:
    if not store.delete_diary(_app_view(token).id, entry_id):
        raise HTTPException(404, "unknown_entry")
    return {"deleted": True}


@router.get("/patient-app/{token}/sick")
def my_sickness(token: str) -> dict:
    """Stav omluvy pro nemoc: kolik nocí se nepočítá do plnění plánu a do kdy (docs/28 §F4)."""
    v = _app_view(token)
    excused, long_eps = v.sick()
    open_ep = next((e for e in reversed(store.sick_episodes(v.id)) if not e["date_to"]), None)
    return {"excused_nights": len(excused), "excused_dates": sorted(d.isoformat() for d in excused),
            "open_episode": _diary_out(open_ep) if open_ep else None, "long_sickness": bool(long_eps),
            "max_nights": SICK_MAX_NIGHTS_PER_EPISODE}


@router.post("/patient-app/{token}/diary/{entry_id}/close")
def recovered(token: str, entry_id: int) -> dict:
    """„Už jsem zdravý/á“: uzavře otevřenou epizodu nemoci ke včerejší noci."""
    v = _app_view(token)
    until = (max(v.today, date.today()) - timedelta(days=1)).isoformat()
    if not store.close_diary(v.id, entry_id, until):
        raise HTTPException(404, "unknown_or_closed")
    return {"closed": True, "date_to": until}


class ExtendIn(BaseModel):
    until: date
    note: str | None = Field(default=None, max_length=300)


@router.post("/patients/{pid}/sick/{entry_id}/extend")
def extend_sickness(pid: str, entry_id: int, body: ExtendIn) -> dict:
    """Lékař prodlouží omluvu nad 14 nocí (dlouhodobá nemoc), se záznamem proč."""
    if not any(e["id"] == entry_id for e in store.sick_episodes(pid)):
        raise HTTPException(404, "unknown_episode")
    store.extend_sick(entry_id, body.until.isoformat(), "doctor", (body.note or "").strip() or None)
    return {"extended_until": body.until.isoformat()}


# --- poznámky pacienta (docs/28 §F1)

class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    note_date: date | None = None
    shared: bool = False  # „Ukázat lékaři“; výchozí soukromá
    for_visit: bool = False  # „Na kontrolu“


def _note_out(n: dict) -> dict:
    return {k: n[k] for k in ("id", "note_date", "text", "shared", "for_visit", "created_at", "updated_at")}


@router.get("/patient-app/{token}/notes")
def my_notes(token: str) -> list[dict]:
    return [_note_out(n) for n in store.list_notes(_app_view(token).id)]


@router.post("/patient-app/{token}/notes")
def add_note(token: str, body: NoteIn) -> dict:
    v = _app_view(token)
    if not body.text.strip():
        raise HTTPException(422, "empty_text")
    nid = store.save_note(v.id, None, (body.note_date or max(v.today, date.today())).isoformat(), body.text.strip(),
                          body.shared, body.for_visit)
    return _note_out(next(n for n in store.list_notes(v.id) if n["id"] == nid))


@router.put("/patient-app/{token}/notes/{note_id}")
def edit_note(token: str, note_id: int, body: NoteIn) -> dict:
    v = _app_view(token)
    if not body.text.strip():
        raise HTTPException(422, "empty_text")
    cur = next((n for n in store.list_notes(v.id) if n["id"] == note_id), None)
    if not cur or store.save_note(v.id, note_id, (body.note_date.isoformat() if body.note_date else cur["note_date"]),
                                  body.text.strip(), body.shared, body.for_visit) is None:
        raise HTTPException(404, "unknown_note")
    return _note_out(next(n for n in store.list_notes(v.id) if n["id"] == note_id))


@router.delete("/patient-app/{token}/notes/{note_id}")
def remove_note(token: str, note_id: int) -> dict:
    if not store.delete_note(_app_view(token).id, note_id):
        raise HTTPException(404, "unknown_note")
    return {"deleted": True}


@router.get("/patients/{pid}/notes")
def patient_notes(pid: str) -> list[dict]:
    """Poznámky, které pacient sdílel s lékařem. Soukromé poznámky personál nevidí."""
    return [_note_out(n) for n in store.list_notes(pid, shared_only=True)]


@router.get("/patients/{pid}/diary")
def patient_diary(pid: str) -> list[dict]:
    """Deník pacienta pro lékaře a sestru (složka pacienta)."""
    return [_diary_out(d) for d in store.list_diary(pid)]


# --- personál

@router.get("/component-requests")
def list_requests(status: Literal["open", "ready", "done", "rejected", "active", "all"] = "active",
                  days: int | None = None) -> list[dict]:
    """Žádosti o pomůcky pro personál. Hloubka výpisu: `status` (active = otevřené a připravené, all = i vyřízené
    a zamítnuté) a `days` (jen žádosti za posledních N dní)."""
    rows = store.list_component_requests(limit=500)
    if status == "active":
        rows = [r for r in rows if r["status"] in ("open", "ready")]
    elif status != "all":
        rows = [r for r in rows if r["status"] == status]
    if days:
        since = (datetime.now(UTC) - timedelta(days=days)).isoformat()
        rows = [r for r in rows if r["created_at"] >= since]
    try:
        data = datastore.snapshot()
        today = datastore.demo_today(data)
    except Exception:  # FHIR nedostupný: žádosti ukážeme i bez informace o nároku
        data, today = {}, None
    out = []
    for r in rows:
        pid = r["patient_id"]
        ent = (PatientView(data[pid], today).detail().get("entitlements") or {}) if pid in data else {}
        out.append({**_req_out(r), "patient_id": r["patient_id"], "patient_display": _display(r["patient_id"]),
                    "entitled": {c: bool(ent.get(c, {}).get("entitled_now")) for c in r["components"]},
                    "due": {c: ent.get(c, {}).get("due") for c in r["components"]}})
    return out


class StatusIn(BaseModel):
    status: Literal["open", "ready", "done", "rejected"]
    reason: str | None = Field(default=None, max_length=300)  # důvod u „Nelze vyřídit“, vidí ho pacient
    notify_sms: bool = True


AIDS_SMS = {"ready": "ClinicFlow: vaše pomůcky ({what}) jsou připravené k vyzvednutí ve spánkové ambulanci.",
            "rejected": "ClinicFlow: vaši žádost o pomůcky ({what}) se nepodařilo vyřídit. Podrobnosti najdete v "
                        "aplikaci, nebo se ozvěte ambulanci."}


@router.post("/component-requests/{req_id}/status")
def set_status(req_id: int, body: StatusIn) -> dict:
    """Změna stavu žádosti. „Připraveno“ a „Nelze vyřídit“ pacienta upozorní v aplikaci a (se souhlasem) SMS (#69)."""
    if body.status == "rejected" and not (body.reason or "").strip():
        raise HTTPException(422, "reason_required")
    if not store.set_component_request_status(req_id, body.status, (body.reason or "").strip() or None):
        raise HTTPException(404, "unknown_request")
    sms_status = "not_needed"
    r = store.get_component_request(req_id)
    if r and body.status in ("ready", "rejected"):
        mail.notify(r["patient_id"], "aids")
    if r and body.status in AIDS_SMS and body.notify_sms:
        stage = f"aids_{body.status}"
        if store.notification_sent(r["patient_id"], stage, str(req_id)):
            sms_status = "already_sent"
        else:
            what = ", ".join(COMPONENTS.get(c, c) for c in r["components"])
            text = AIDS_SMS[body.status].format(what=what)
            res = sms.send_to_patient(r["patient_id"], _display(r["patient_id"]), text, f"aids-{req_id}-{body.status}")
            if res.ok:
                store.log_notification(r["patient_id"], stage, str(req_id), res.provider)
            sms_status = res.status
    return {"id": req_id, "status": body.status, "status_label": STATUS_LABEL[body.status], "sms": sms_status}
