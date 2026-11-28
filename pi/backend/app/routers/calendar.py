"""Kalendář objednávání pacientů. Termíny z FHIR `Appointment` (seed, import z NIS) se zobrazují vedle lokálních;
úprava nebo zrušení FHIR termínu vytvoří lokální záznam se stejným ID, který ho nahradí. Každá změna se zapisuje
zpět do FHIR (při výpadku do outboxu), takže `next_visit`, `visit_due` i předkontrolní dotazník zůstanou v souladu."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app import store
from app.config import get_settings
from app.connectors import registry
from app.domain import calendar as cal
from app.fhir import codes as c
from app.fhir.appointment import build
from app.fhir.client import FhirClient, FhirError
from app.services import datastore, sms
from app.services.patient_view import PatientView

router = APIRouter(tags=["calendar"])
KindCode = Literal["kontrola-pap", "prvni-vysetreni", "predani-pg", "komponenty", "psg", "titrace", "jine"]


class AppointmentIn(BaseModel):
    patient_id: str
    start: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
    kind: KindCode = "kontrola-pap"
    minutes: int | None = Field(default=None, ge=5, le=720)
    resource: str | None = None
    note: str | None = Field(default=None, max_length=300)
    notify: bool = True  # poslat pacientovi SMS s potvrzením


class AppointmentPatch(BaseModel):
    start: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
    kind: KindCode | None = None
    minutes: int | None = Field(default=None, ge=5, le=720)
    resource: str | None = None
    note: str | None = Field(default=None, max_length=300)
    notify: bool = True  # poslat pacientovi SMS o změně


def _today() -> date:
    return datastore.demo_today(datastore.snapshot())


def _display(pid: str) -> str:
    data = datastore.snapshot()
    return PatientView(data[pid], _today()).display if pid in data else pid


def _guess_kind(text: str) -> str:
    t = (text or "").lower()
    return "prvni-vysetreni" if "prvn" in t else "kontrola-pap"


def _seed_appointments() -> list[dict]:
    """FHIR termíny jako pohled kalendáře (bez zdroje: nezabírají ambulanci, jen pacienta)."""
    out = []
    for pid, res in datastore.snapshot().items():
        for a in res.get("Appointment", []):
            if not a.get("start"):
                continue
            start = a["start"][:16]
            end = (a.get("end") or a["start"])[:16]
            if end <= start:
                end = cal.fmt(cal.parse(start) + timedelta(minutes=20))
            minutes = int((cal.parse(end) - cal.parse(start)).total_seconds() // 60)
            coding = ((a.get("serviceType") or [{}])[0].get("coding") or [{}])[0]
            kind = coding.get("code") or _guess_kind(a.get("description", ""))
            out.append({"id": a["id"], "patient_id": pid, "start": start, "end": end, "minutes": minutes,
                        "kind": kind if kind in cal.KINDS else "kontrola-pap", "resource": None,
                        "note": a.get("description"),
                        "status": "cancelled" if a.get("status") == "cancelled" else "booked",
                        "source": "fhir"})
    return out


def _all() -> list[dict]:
    local = store.list_appointments()
    ids = {a["id"] for a in local}
    return [{**a, "source": "local"} for a in local] + [a for a in _seed_appointments() if a["id"] not in ids]


def _out(a: dict) -> dict:
    c = store.get_confirmation(a["id"])  # potvrzení účasti SMS „OK“ (routers/visit_confirm.py)
    conf = c["status"] if c and c["start"][:16] == a["start"][:16] else None
    return {**a, "display": _display(a["patient_id"]), "kind_label": cal.KINDS.get(a["kind"], (a["kind"],))[0],
            "confirmation": conf}


def _mirror(a: dict) -> str:
    client, stored = FhirClient(), "fhir"
    try:
        client.transaction([build(a)])
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox
        store.add_outbox("fhir-transaction", [build(a)], error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    return stored


def _when_cs(a: dict) -> str:
    d = cal.parse(a["start"])
    return f"{d.day}. {d.month}. {d.year} v {d:%H:%M}"


def sms_text(event: str, a: dict) -> str:
    """Text SMS o termínu. Bez klinických údajů (jen kdy a kde), s kontaktem na ambulanci, je-li nastaven."""
    s = get_settings()
    contact = f" na tel. {s.ambulance_phone}" if s.ambulance_phone else ""
    what = ("noční vyšetření ve spánkové laboratoři, nástup" if a["kind"] in ("psg", "titrace")
            else "návštěva spánkové ambulance")
    when = _when_cs(a)
    if event == "cancelled":
        return f"SomnoFlow: váš termín {when} byl zrušen. Pro nový termín se ozvěte prosím{contact}."
    head = "váš termín byl změněn" if event == "moved" else "máte objednaný termín"
    return (f"SomnoFlow: {head}: {what} {when}. Pokud nemůžete přijít, ozvěte se prosím{contact}.")


def _notify(event: str, a: dict, wanted: bool) -> dict:
    """SMS pacientovi (souhlas a telefon řeší sms.send_to_patient), každá změna termínu nejvýš jednou."""
    if not wanted:
        return {"status": "not_requested"}
    episode = f"{a['id']}@{a['start']}"
    stage = f"appt_{event}"
    if store.notification_sent(a["patient_id"], stage, episode):
        return {"status": "already_sent"}
    r = sms.send_to_patient(a["patient_id"], _display(a["patient_id"]), sms_text(event, a), f"{a['id']}-{event}")
    if r.ok:
        store.log_notification(a["patient_id"], stage, episode, r.provider)
    return {"status": r.status, "provider": r.provider}


def _check(a: dict, ignore_id: str | None = None) -> None:
    start, end = cal.parse(a["start"]), cal.parse(a["end"])
    err = cal.validate(a["kind"], a["resource"], start, end, _today())
    if err:
        raise HTTPException(422, err)
    hits = cal.conflicts(_all(), a["patient_id"], a["resource"], start, end, ignore_id)
    if hits:
        raise HTTPException(409, {"error": "conflict", "conflicts": [_out(h) for h in hits[:5]]})


@router.post("/sim/calendar/seed")
def reseed() -> dict:
    """Smaže lokální termíny a naplní kalendář demo daty (tento a příští týden, ambulance i noční laboratoř)."""
    from app.seed import demo_calendar
    removed = store.delete_local_appointments()
    return {"removed": removed, "created": demo_calendar.seed(force=True)}


@router.get("/appointments/meta")
def meta() -> dict:
    kinds = [{"code": k, "label": v[0], "minutes": v[1], "resources": cal.resources_for(k)}
             for k, v in cal.KINDS.items()]
    return {"kinds": kinds,
            "ambulances": cal.AMBULANCES, "beds": cal.BEDS, "step_min": cal.STEP_MIN,
            "hours": {"from": "07:00", "to": "16:00", "days": "po až pá"}, "today": _today().isoformat()}


@router.get("/appointments")
def list_(date_from: str = Query(alias="from"), date_to: str = Query(alias="to"),
          patient_id: str | None = None, include_cancelled: bool = False) -> list[dict]:
    rows = [a for a in _all() if a["end"] >= date_from and a["start"] < date_to
            and (not patient_id or a["patient_id"] == patient_id) and (include_cancelled or a["status"] != "cancelled")]
    return [_out(a) for a in sorted(rows, key=lambda a: (a["start"], a["id"]))]


@router.get("/appointments/context")
def context(patient_id: str, start: str = Query(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$"),
            kind: KindCode = "kontrola-pap", ignore_id: str | None = None) -> dict:
    """Co dalšího pacient má kolem zvoleného času, aby to lékař viděl při objednání: termíny spánkového centra,
    vyšetření na jiných odděleních z aktivního NIS (konektor), nemoc nahlášená v aplikaci. Jen upozornění."""
    data = datastore.snapshot()
    if patient_id not in data:
        raise HTTPException(404, "patient_not_found")
    today = _today()
    when = cal.parse(start)
    lo, hi = (when - timedelta(days=30)).isoformat(), (when + timedelta(days=90)).isoformat()
    items = [{"start": a["start"], "end": a["end"], "title": cal.KINDS.get(a["kind"], (a["kind"],))[0],
              "department": "Spánkové centrum", "category": "lab" if a["kind"] in ("psg", "titrace") else "visit",
              "kind": a["kind"], "source": "somnoflow", "id": a["id"]}
             for a in _all() if a["patient_id"] == patient_id and a["status"] != "cancelled"
             and a["id"] != ignore_id and lo <= a["start"] <= hi]
    nis, exchange, nis_error = registry.get(), "", None
    rc = next((i["value"] for i in data[patient_id]["Patient"][0].get("identifier", []) if i.get("system") == c.RCIS),
              None)
    if rc:
        try:
            found, exchange = nis.fetch_schedule(rc, today)
            items += [{"start": x.start, "end": x.end, "title": x.title, "department": x.department,
                       "category": x.category, "kind": None, "source": x.source} for x in found
                      if lo <= x.start <= hi]
        except Exception as e:  # NIS nedostupný: kalendář funguje dál, lékař uvidí, že rozvrh z NIS chybí
            nis_error = str(e)[:200]
    sick = [{"date_from": d["date_from"], "date_to": d["date_to"]} for d in store.list_diary(patient_id, 20)
            if d["kind"] == "nemoc"]
    return {"patient_id": patient_id, "start": start, "nis": nis.id, "nis_error": nis_error, "exchange": exchange,
            "items": sorted(items, key=lambda x: x["start"]), "hints": cal.context_hints(when, kind, items, sick)}


@router.get("/appointments/slots")
def slots(day: str, kind: KindCode = "kontrola-pap", resource: str | None = None, minutes: int | None = None) -> dict:
    try:
        d = date.fromisoformat(day)
    except ValueError:
        raise HTTPException(422, "bad_date") from None
    mins = minutes or cal.KINDS[kind][1]
    allr = _all()
    return {"day": day, "minutes": mins,
            "resources": {r: cal.free_slots(allr, kind, r, d, mins, _today())
                          for r in ([resource] if resource else cal.resources_for(kind))}}


@router.post("/appointments")
def create(body: AppointmentIn) -> dict:
    if body.patient_id not in datastore.snapshot():
        raise HTTPException(404, "patient_not_found")
    label, default_min, _ = cal.KINDS[body.kind]
    minutes = body.minutes or default_min
    start = cal.parse(body.start)
    a = {"id": store.new_appointment_id(body.patient_id, body.start), "patient_id": body.patient_id,
         "start": body.start,
         "end": cal.fmt(start + timedelta(minutes=minutes)), "minutes": minutes, "kind": body.kind,
         "resource": body.resource or cal.resources_for(body.kind)[0], "note": body.note or label, "status": "booked"}
    _check(a)
    store.save_appointment(a)
    return {**_out({**a, "source": "local"}), "stored": _mirror(a), "sms": _notify("created", a, body.notify)}


def _find(appt_id: str) -> dict:
    a = next((x for x in _all() if x["id"] == appt_id), None)
    if not a:
        raise HTTPException(404, "appointment_not_found")
    return a


@router.put("/appointments/{appt_id}")
def update(appt_id: str, body: AppointmentPatch) -> dict:
    cur = _find(appt_id)
    if cur["status"] == "cancelled":
        raise HTTPException(409, "appointment_cancelled")
    kind = body.kind or cur["kind"]
    minutes = body.minutes or (cur["minutes"] if kind == cur["kind"] else cal.KINDS[kind][1])
    allowed = cal.resources_for(kind)
    resource = body.resource or (cur["resource"] if cur["resource"] in allowed else allowed[0])
    start = body.start or cur["start"]
    a = {**cur, "start": start, "end": cal.fmt(cal.parse(start) + timedelta(minutes=minutes)), "minutes": minutes,
         "kind": kind, "resource": resource, "status": "booked",
         "note": body.note if body.note is not None else cur["note"]}
    _check(a, ignore_id=appt_id)
    store.save_appointment(a)
    moved = a["start"] != cur["start"] or a["resource"] != cur["resource"]
    return {**_out({**a, "source": "local"}), "stored": _mirror(a),
            "sms": _notify("moved", a, body.notify) if moved else {"status": "not_needed"}}


@router.delete("/appointments/{appt_id}")
def cancel(appt_id: str, notify: bool = True) -> dict:
    cur = _find(appt_id)
    a = {**cur, "resource": cur["resource"] or cal.AMBULANCES[0], "status": "cancelled"}
    store.save_appointment(a)
    sent = _notify("cancelled", cur, notify) if cur["status"] != "cancelled" else {"status": "not_needed"}
    return {**_out({**a, "source": "local"}), "stored": _mirror(a), "sms": sent}


# --- #72: hromadné rušení, hodina termínu, termíny v aplikaci pacienta -------------------------------------------

def visit_time(patient_id: str, day: str) -> str | None:
    """Čas („9:30“) objednaného termínu pacienta v daný den z kalendáře; pro připomínku SMS."""
    hit = sorted(a["start"] for a in _all()
                 if a["patient_id"] == patient_id and a["status"] != "cancelled" and a["start"][:10] == day[:10])
    return f"{int(hit[0][11:13])}:{hit[0][14:16]}" if hit else None


def bulk_sms_text(appts: list[dict]) -> str:
    """Jedna SMS za všechny zrušené termíny pacienta. Důvod je interní (nemoc lékaře…), pacient dostane „provozní“."""
    s = get_settings()
    contact = f" na tel. {s.ambulance_phone}" if s.ambulance_phone else ""
    whens = [_when_cs(a) for a in sorted(appts, key=lambda a: a["start"])]
    what = f"váš termín {whens[0]} byl zrušen" if len(whens) == 1 else f"vaše termíny {', '.join(whens)} byly zrušeny"
    return f"SomnoFlow: {what} z provozních důvodů. Omlouváme se, pro nový termín se ozvěte prosím{contact}."


class BulkCancelIn(BaseModel):
    date_from: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    date_to: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    resource: str | None = None
    reason: str = Field(min_length=3, max_length=200)  # interní, do poznámky termínu (ne do SMS)
    notify: bool = True


@router.post("/appointments/bulk-cancel")
def bulk_cancel(body: BulkCancelIn) -> dict:
    """Hromadné zrušení (nemoc lékaře, svátek): všechny objednané termíny ve dnech, volitelně jen jedna ambulance
    či lůžko. Každý pacient dostane jednu SMS za všechny své zrušené termíny. Záznamy zůstanou se stavem cancelled."""
    hi = body.date_to or body.date_from
    if hi < body.date_from:
        raise HTTPException(422, "date_range")
    if body.date_from < _today().isoformat():
        raise HTTPException(422, "in_the_past")
    hits = [a for a in _all() if a["status"] != "cancelled" and body.date_from <= a["start"][:10] <= hi
            and (not body.resource or a["resource"] == body.resource)]
    done = []
    for a in hits:
        note = " ".join(x for x in [(a.get("note") or "").strip(), f"[zrušeno hromadně: {body.reason.strip()}]"] if x)
        c = {**a, "resource": a["resource"] or cal.AMBULANCES[0], "status": "cancelled", "note": note}
        store.save_appointment(c)
        done.append(c)
    stored = "none"
    if done:
        client, stored = FhirClient(), "fhir"
        try:
            client.transaction([build(a) for a in done])
            datastore.invalidate()
        except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox
            store.add_outbox("fhir-transaction", [build(a) for a in done], error=str(e)[:500])
            stored = "outbox"
        finally:
            client.close()
    by_patient: dict[str, list[dict]] = {}
    for a in done:
        by_patient.setdefault(a["patient_id"], []).append(a)
    sms_out = {}
    for pid, appts in sorted(by_patient.items()):
        if not body.notify:
            sms_out[pid] = "not_requested"
            continue
        episode = "bulk@" + ",".join(sorted(f"{a['id']}@{a['start']}" for a in appts))
        if store.notification_sent(pid, "appt_bulk_cancelled", episode):
            sms_out[pid] = "already_sent"
            continue
        r = sms.send_to_patient(pid, _display(pid), bulk_sms_text(appts), f"{pid}-bulk-{body.date_from}")
        if r.ok:
            store.log_notification(pid, "appt_bulk_cancelled", episode, r.provider)
        sms_out[pid] = r.status
    return {"cancelled": len(done), "patients": len(by_patient), "stored": stored, "sms": sms_out,
            "items": [_out({**a, "source": "local"}) for a in done]}


@router.get("/patient-app/{token}/appointments")
def patient_appointments(token: str) -> list[dict]:
    """Termíny pacienta v jeho aplikaci (jen čtení): budoucí objednané i nedávno zrušené, bez interních poznámek."""
    from app.routers.kiosk import _app_view  # token aplikace → pacient

    pid = _app_view(token).id
    today = _today().isoformat()
    out = []
    mine = sorted((a for a in _all() if a["patient_id"] == pid and a["start"][:10] >= today), key=lambda a: a["start"])
    for a in mine:
        lab = cal.KINDS.get(a["kind"], ("", 0, ""))[2] == "lab"
        amb = f"Spánková ambulance, {a['resource']}" if a["resource"] else "Spánková ambulance"
        place = "Spánková laboratoř (nástup večer)" if lab else amb
        out.append({"start": a["start"], "end": a["end"], "title": cal.KINDS.get(a["kind"], (a["kind"],))[0],
                    "place": place, "status": a["status"], "confirmation": _out(a)["confirmation"]})
    return out

