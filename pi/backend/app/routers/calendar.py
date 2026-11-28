"""Kalendář objednávání pacientů. Termíny z FHIR `Appointment` (seed, import z NIS) se zobrazují vedle lokálních;
úprava nebo zrušení FHIR termínu vytvoří lokální záznam se stejným ID, který ho nahradí. Každá změna se zapisuje
zpět do FHIR (lokální termín je přímo FHIR `Appointment`, store.py; při výpadku 503), takže `next_visit`,
`visit_due` i předkontrolní dotazník zůstanou v souladu."""

from __future__ import annotations

import logging
from contextlib import contextmanager
from datetime import UTC, date, datetime, timedelta
from typing import Literal
from urllib.parse import unquote

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from app import store
from app.config import get_settings
from app.connectors import registry
from app.connectors.base import NisAppointment
from app.domain import calendar as cal
from app.domain.cz import ITEM_CS
from app.domain.sleep import visit_for
from app.fhir import codes as c
from app.services import datastore, sms
from app.services.patient_view import PatientView

router = APIRouter(tags=["calendar"])
log = logging.getLogger("somnoflow.calendar")
KindCode = Literal["kontrola-pap", "prvni-vysetreni", "predani-pg", "komponenty", "psg", "titrace", "jine"]


class AppointmentIn(BaseModel):
    patient_id: str
    start: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
    kind: KindCode = "kontrola-pap"
    minutes: int | None = Field(default=None, ge=5, le=24 * 60)  # hospitalizace 18 h
    resource: str | None = None
    note: str | None = Field(default=None, max_length=300)
    notify: bool = True  # poslat pacientovi SMS s potvrzením


class AppointmentPatch(BaseModel):
    start: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
    kind: KindCode | None = None
    minutes: int | None = Field(default=None, ge=5, le=24 * 60)  # hospitalizace 18 h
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
    rows = [{**a, "source": "local"} for a in local] + [a for a in _seed_appointments() if a["id"] not in ids]
    return [{**a, "resource": cal.room(a.get("resource"))} for a in rows]


def _out(a: dict) -> dict:
    c = store.get_confirmation(a["id"])  # potvrzení účasti SMS „OK“ (routers/visit_confirm.py)
    conf = c["status"] if c and c["start"][:16] == a["start"][:16] else None
    return {**a, "display": _display(a["patient_id"]), "kind_label": cal.KINDS.get(a["kind"], (a["kind"],))[0],
            "confirmation": conf}


def _when_cs(a: dict) -> str:
    d = cal.parse(a["start"])
    return f"{d.day}. {d.month}. {d.year} v {d:%H:%M}"


def sms_text(event: str, a: dict) -> str:
    """Text SMS o termínu. Bez klinických údajů (jen kdy a kde), s kontaktem na ambulanci, je-li nastaven."""
    s = get_settings()
    contact = f" na tel. {s.ambulance_phone}" if s.ambulance_phone else ""
    what = ("pobyt ve spánkové laboratoři, nástup" if a["kind"] in ("psg", "titrace")
            else "návštěva spánkové ambulance")
    when = _when_cs(a)
    if event == "cancelled":
        return f"ClinicFlow: váš termín {when} byl zrušen. Pro nový termín se ozvěte prosím{contact}."
    head = "váš termín byl změněn" if event == "moved" else "máte objednaný termín"
    return (f"ClinicFlow: {head}: {what} {when}. Pokud nemůžete přijít, ozvěte se prosím{contact}.")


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
    err = cal.validate(a["kind"], a["resource"], start, end, _today(), closed_set())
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
            "hours": {"from": "07:00", "to": "16:00", "days": "po až pá"}, "lab_start": "13:00",
            "today": _today().isoformat()}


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
    hints = cal.context_hints(when, kind, items, sick)
    if when.date() in closed_set():
        hints.insert(0, {"severity": "warn", "code": "closed_day", "text": "Tento den má ambulance zavřeno."})
    if kind == "kontrola-pap":  # plán kontrol na PAP: co se na této kontrole předepisuje (domain/sleep.py)
        plan = PatientView(data[patient_id], datastore.demo_today(data)).pap_plan() or []
        v = visit_for(plan, when.date())
        if v:
            what = ", ".join(ITEM_CS.get(i, i) for i in v["items"])
            hints.append({"severity": "info", "code": "pap_plan", "text": f"{v['label']} (plán {_cz_day(v['due'])})"
                          + (f": předepsat {what}." if what else ": kontrola používání přístroje.")})
    return {"patient_id": patient_id, "start": start, "nis": nis.id, "nis_error": nis_error, "exchange": exchange,
            "items": sorted(items, key=lambda x: x["start"]), "hints": hints}


def _cz_day(iso: str) -> str:
    d = date.fromisoformat(iso[:10])
    return f"{d.day}. {d.month}. {d.year}"


@router.get("/appointments/slots")
def slots(day: str, kind: KindCode = "kontrola-pap", resource: str | None = None, minutes: int | None = None) -> dict:
    try:
        d = date.fromisoformat(day)
    except ValueError:
        raise HTTPException(422, "bad_date") from None
    mins = minutes or cal.KINDS[kind][1]
    allr = _all()
    return {"day": day, "minutes": mins,
            "resources": {r: cal.free_slots(allr, kind, r, d, mins, _today(), closed_set())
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
    return {**_out({**a, "source": "local"}), "stored": "fhir", "sms": _notify("created", a, body.notify),
            "nis": to_nis(a, "created")}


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
    return {**_out({**a, "source": "local"}), "stored": "fhir",
            "sms": _notify("moved", a, body.notify) if moved else {"status": "not_needed"},
            "nis": to_nis(a, "moved" if moved else "changed")}


@router.delete("/appointments/{appt_id}")
def cancel(appt_id: str, notify: bool = True) -> dict:
    cur = _find(appt_id)
    a = {**cur, "resource": cur["resource"] or cal.AMBULANCES[0], "status": "cancelled"}
    store.save_appointment(a)
    sent = _notify("cancelled", cur, notify) if cur["status"] != "cancelled" else {"status": "not_needed"}
    return {**_out({**a, "source": "local"}), "stored": "fhir", "sms": sent,
            "nis": to_nis(a, "cancelled") if cur["status"] != "cancelled" else "not_needed"}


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
    return f"ClinicFlow: {what} z provozních důvodů. Omlouváme se, pro nový termín se ozvěte prosím{contact}."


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
        done.append(c)
    store.save_appointments(done)  # jedna dávka; výpadek FHIR = 503 a nic se nezruší
    stored = "fhir" if done else "none"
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
    nis = {a["id"]: to_nis(a, "cancelled") for a in done}
    return {"cancelled": len(done), "patients": len(by_patient), "stored": stored, "sms": sms_out, "nis": nis,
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


# --- #72: synchronizace kalendáře s NIS přes konektor (AMIS = NIS-A, HL7 SIU; budoucí NIS-B = FHIR Appointment) ----
# Kalendář nezná konkrétní NIS: posílá a přijímá neutrální `NisAppointment` přes aktivní konektor (registry).

def _rc(pid: str) -> str | None:
    res = datastore.snapshot().get(pid)
    rc = PatientView(res, _today()).rc if res else None
    return rc.replace("/", "") if rc else None


def _pid_by_rc(rc: str) -> str | None:
    rc = rc.replace("/", "")
    return next((pid for pid, res in datastore.snapshot().items()
                 if any(i.get("system", "").endswith("/rcis") and str(i.get("value", "")).replace("/", "") == rc
                        for i in res["Patient"][0].get("identifier", []))), None)


def to_nis(a: dict, event: str) -> str:
    """Změna termínu do aktivního NIS. Výpadek NIS objednání nezastaví: vrací stav doručení (delivered/failed…)."""
    rc = _rc(a["patient_id"])
    if not rc:
        return "no_rc"
    filler = a["id"].split("-nis-", 1)[1] if "-nis-" in a["id"] else None  # termín založený z NIS nese jeho ID
    try:
        return registry.get().send_appointment(NisAppointment(
            rc=rc, start=a["start"], end=a["end"], status=a["status"], kind=a["kind"],
            title=cal.KINDS.get(a["kind"], (a["kind"],))[0], resource=a["resource"], placer_id=a["id"],
            filler_id=filler, event=event, patient_id=a["patient_id"])).status
    except Exception:  # noqa: BLE001 - NIS nesmí shodit kalendář
        log.exception("odeslání termínu %s do NIS selhalo", a["id"])
        return "failed"


@router.post("/nis/appointments")
async def nis_inbound(request: Request, nis: str | None = None) -> dict:
    """Příjem termínu z NIS (HL7 SIU od AMIS, FHIR Appointment od NIS-B), typicky z integračního enginu.
    Nový termín, přesun i zrušení se promítnou do kalendáře a do FHIR; zpět do NIS se neposílají (žádná smyčka).
    NIS je pro své termíny zdroj pravdy: kolize s jiným termínem nebo mimo ordinační dobu se uloží a ukáže
    jako varování k řešení lékařem, nic se potichu neopravuje."""
    try:
        conn = registry.get(nis)
    except KeyError as e:
        raise HTTPException(404, "unknown_nis") from e
    try:
        n = conn.parse_appointment((await request.body()).decode("utf-8", "replace"))
        cal.parse(n.start), cal.parse(n.end)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    pid = _pid_by_rc(n.rc)
    if not pid:
        raise HTTPException(404, "patient_unknown")  # nejdřív příjem pacienta (POST /patients, fetch_patient)
    by_id = {a["id"]: a for a in _all()}
    nis_id = f"{pid}-nis-{''.join(ch for ch in (n.filler_id or '') if ch.isalnum() or ch in '-_.')}"
    cur = by_id.get(n.placer_id or "") if n.placer_id and by_id.get(n.placer_id, {}).get("patient_id") == pid \
        else by_id.get(nis_id) if n.filler_id else None
    if not cur and not n.filler_id:
        raise HTTPException(422, "zpráva nemá ID termínu v NIS ani v ClinicFlow")
    if not cur and n.status == "cancelled":
        return {"status": "ignored", "reason": "zrušení neznámého termínu"}
    kind = n.kind if n.kind in cal.KINDS else (cur["kind"] if cur else _guess_kind(n.title))
    allowed = cal.resources_for(kind)
    resource = n.resource if n.resource in allowed else cur["resource"] if cur and cur["resource"] in allowed \
        else allowed[0]
    minutes = max(5, int((cal.parse(n.end) - cal.parse(n.start)).total_seconds() // 60))
    a = {"id": cur["id"] if cur else nis_id, "patient_id": pid, "start": n.start, "end": n.end, "minutes": minutes,
         "kind": kind, "resource": resource, "note": cur["note"] if cur else f"Z NIS ({conn.id}): {n.title}",
         "status": n.status}
    warnings = []
    if a["status"] == "booked":
        try:
            _check(a, ignore_id=a["id"])
        except HTTPException as e:
            warnings.append(e.detail)
    store.save_appointment(a)
    return {"status": "cancelled" if a["status"] == "cancelled" else "updated" if cur else "created",
            "appointment": _out({**a, "source": "local"}), "stored": "fhir", "warnings": warnings}


@router.get("/sim/nis/appointment-example")
def nis_example(nis: str = "nis-a") -> dict:
    """Ukázková zpráva o termínu, jak by ji poslal NIS (pro předvedení příjmu na stránce Integrace).
    ponytail: zná oba demo konektory jménem; skutečný NIS zprávu posílá sám přes integrační engine."""
    import json

    from app.connectors.nis_a_hl7v2 import build_siu
    from app.connectors.nis_b_fhir import build_appointment

    if nis not in ("nis-a", "nis-b"):
        raise HTTPException(404, "unknown_nis")
    pid = next((p for p in sorted(datastore.snapshot()) if _rc(p)), None)
    if not pid:
        raise HTTPException(404, "patient_not_found")
    day = _today() + timedelta(days=1)
    while day.weekday() >= 5:
        day += timedelta(days=1)
    stamp = datetime.now(UTC).strftime("%H%M%S")
    n = NisAppointment(rc=_rc(pid) or "", start=f"{day}T13:00", end=f"{day}T13:30", status="booked",
                       kind="kontrola-pap", title="Kontrola PAP", resource="Ambulance 2", filler_id=f"AMIS-{stamp}")
    payload = build_siu(n) if nis == "nis-a" else json.dumps({**build_appointment(n), "id": f"B-{stamp}"},
                                                              ensure_ascii=False, indent=2)
    return {"nis": nis, "patient_id": pid, "payload": payload}


# --- Úkoly ambulance v kalendáři (TODO list) ------------------------------------------------------------------------
# Stav aplikace (pracovní úkoly personálu), ne pacientská data, proto SQLite. Vlastní tabulka, ať nesahá do store.py.
_TODO_SQL = """CREATE TABLE IF NOT EXISTS staff_todos (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL,
  due TEXT, done INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, done_at TEXT, created_by TEXT, done_by TEXT)"""
DAY = r"^\d{4}-\d{2}-\d{2}$"


@contextmanager
def _todos():
    with store._lock, store.connect() as conn:  # noqa: SLF001 - sdílený zámek SQLite
        conn.execute(_TODO_SQL)
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(staff_todos)")}
        for col in ("created_by", "done_by"):  # migrace: autor úkolu a kdo ho odškrtl
            if col not in cols:
                conn.execute(f"ALTER TABLE staff_todos ADD COLUMN {col} TEXT")
        yield conn


def staff_label(request: Request) -> str | None:
    """Kdo je přihlášený na webu: hlavičky z proxy (web/src/app/api/[...path]). Účet od správce má popisek
    z profilu (titul a jméno), výchozí účty popisek role. Bez webu (přímé API s tokenem) None."""
    user = request.headers.get("x-staff-user")
    if not user:
        return None
    acc = store.get_account(user)
    if acc and acc.get("label"):
        return acc["label"]
    return unquote(request.headers.get("x-staff-label") or "") or user


class TodoIn(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    due: str | None = Field(default=None, pattern=DAY)


class TodoPatch(BaseModel):
    text: str | None = Field(default=None, min_length=1, max_length=300)
    due: str | None = Field(default=None, pattern=r"^(\d{4}-\d{2}-\d{2})?$")  # "" = bez termínu
    done: bool | None = None


def _todo_out(r, today: str) -> dict:
    d = dict(r)
    return {**d, "done": bool(d["done"]), "overdue": bool(not d["done"] and d["due"] and d["due"] < today)}


@router.get("/todos")
def todos() -> dict:
    """Otevřené úkoly podle termínu (bez termínu na konci) a posledních 20 hotových."""
    today = _today().isoformat()
    with _todos() as conn:
        open_ = conn.execute("SELECT * FROM staff_todos WHERE done=0 ORDER BY due IS NULL, due, id").fetchall()
        done = conn.execute("SELECT * FROM staff_todos WHERE done=1 ORDER BY done_at DESC LIMIT 20").fetchall()
    return {"open": [_todo_out(r, today) for r in open_], "done": [_todo_out(r, today) for r in done]}


@router.post("/todos")
def todo_add(body: TodoIn, request: Request) -> dict:
    who = staff_label(request)  # před zámkem _todos (get_account ho bere taky)
    now = datetime.now(UTC).isoformat(timespec="seconds")
    with _todos() as conn:
        tid = conn.execute("INSERT INTO staff_todos(text, due, created_at, created_by) VALUES(?,?,?,?)",
                           (body.text.strip(), body.due, now, who)).lastrowid
        r = conn.execute("SELECT * FROM staff_todos WHERE id=?", (tid,)).fetchone()
    return _todo_out(r, _today().isoformat())


@router.patch("/todos/{todo_id}")
def todo_update(todo_id: int, body: TodoPatch, request: Request) -> dict:
    sets: dict = {}
    if body.text is not None:
        sets["text"] = body.text.strip()
    if body.due is not None:
        sets["due"] = body.due or None
    if body.done is not None:
        sets.update(done=int(body.done), done_at=datetime.now(UTC).isoformat(timespec="seconds") if body.done else None,
                    done_by=staff_label(request) if body.done else None)  # mimo zámek _todos
    with _todos() as conn:
        if sets:
            conn.execute(f"UPDATE staff_todos SET {', '.join(k + '=?' for k in sets)} WHERE id=?",  # noqa: S608 - klíče pevné
                         (*sets.values(), todo_id))
        r = conn.execute("SELECT * FROM staff_todos WHERE id=?", (todo_id,)).fetchone()
    if not r:
        raise HTTPException(404, "todo_not_found")
    return _todo_out(r, _today().isoformat())


@router.delete("/todos/{todo_id}")
def todo_delete(todo_id: int) -> dict:
    with _todos() as conn:
        n = conn.execute("DELETE FROM staff_todos WHERE id=?", (todo_id,)).rowcount
    if not n:
        raise HTTPException(404, "todo_not_found")
    return {"deleted": todo_id}


# --- Zavřené dny (ambulance i laboratoř): ten den nejde nic objednat ---------------------------------------------
# Stav aplikace (provozní kalendář), ne pacientská data, proto SQLite jako úkoly. Už objednané termíny se nemažou,
# personál je zruší hromadně (POST /appointments/bulk-cancel) a pacientům pošle SMS.
_CLOSED_SQL = """CREATE TABLE IF NOT EXISTS closed_days (day TEXT PRIMARY KEY, reason TEXT, created_at TEXT NOT NULL,
  created_by TEXT)"""


@contextmanager
def _closed():
    with store._lock, store.connect() as conn:  # noqa: SLF001 - sdílený zámek SQLite
        conn.execute(_CLOSED_SQL)
        yield conn


def closed_set() -> set[date]:
    with _closed() as conn:
        return {date.fromisoformat(r["day"]) for r in conn.execute("SELECT day FROM closed_days")}


class ClosedDayIn(BaseModel):
    day: str = Field(pattern=DAY)
    reason: str = Field(default="", max_length=200)


def _active_on(day: str) -> list[dict]:
    return [a for a in _all() if a["start"][:10] == day and a["status"] != "cancelled"]


@router.get("/calendar/closed-days")
def closed_list(date_from: str | None = Query(default=None, alias="from"),
                date_to: str | None = Query(default=None, alias="to")) -> list[dict]:
    with _closed() as conn:
        rows = [dict(r) for r in conn.execute("SELECT * FROM closed_days ORDER BY day")]
    lo, hi = (date_from or "")[:10], (date_to or "9999")[:10]
    return [r for r in rows if lo <= r["day"] < hi]


@router.post("/calendar/closed-days", status_code=201)
def closed_add(body: ClosedDayIn, request: Request) -> dict:
    """Zablokuje den. Vrací i termíny, které už na ten den jsou (zůstávají, personál rozhodne, zda je zrušit)."""
    try:
        d = date.fromisoformat(body.day)
    except ValueError:
        raise HTTPException(422, "bad_date") from None
    if d < _today():
        raise HTTPException(422, "in_the_past")
    who = staff_label(request)  # před zámkem (get_account bere stejný zámek)
    with _closed() as conn:
        conn.execute("INSERT OR REPLACE INTO closed_days(day, reason, created_at, created_by) VALUES(?,?,?,?)",
                     (body.day, body.reason.strip(), datetime.now(UTC).isoformat(timespec="seconds"), who))
    booked = _active_on(body.day)
    return {"day": body.day, "reason": body.reason.strip(), "created_by": who, "booked": len(booked)}


@router.delete("/calendar/closed-days/{day}")
def closed_remove(day: str) -> dict:
    with _closed() as conn:
        n = conn.execute("DELETE FROM closed_days WHERE day=?", (day,)).rowcount
    if not n:
        raise HTTPException(404, "not_closed")
    return {"opened": day}
