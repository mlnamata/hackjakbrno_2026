"""ePoukaz podle modulu AMIS*HD (docs/25 §7): editor se šesti panely, akce lékaře, přehled a načtení změn.

Jeden poukaz = jeden zdravotnický prostředek. Poukaz má dva stavy: „Stav ePoukazu“ a „Stav schválení“ (pojišťovna).
Vystavit předpokládá potvrzení všech výstrah z kontroly objednávky („Beru na vědomí“, jako u starší objednávky).
Události výdejny a pojišťovny přicházejí z centrálního úložiště; v simulátoru je vyvolá `POST /sim/epoukaz/{id}/event`
a lékař je načte tlačítkem „Načíst změny“ (SeznamPoukazuZmena).
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app import store
from app.config import get_settings
from app.connectors.erecept import get_connector
from app.domain import epoukaz as dom
from app.domain import orders as rules
from app.fhir.client import FhirClient, FhirError
from app.routers.orders import _context, _justification, _view
from app.services import datastore, order_history, sms

router = APIRouter(tags=["epoukaz"])
CS_ITEM = "https://somnoflow.example.org/fhir/CodeSystem/pap-supply"
SID = "https://somnoflow.example.org/fhir/sid/epoukaz"


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _event(who: str, text: str, **extra) -> dict:
    return {"at": _now(), "by": who, "text": text, **extra}


def _out(e: dict, detail: bool = False) -> dict:
    d = e["doc"]
    base = {"id": e["id"], "patient_id": e["patient_id"], "number": e["number"], "state": e["state"],
            "state_label": dom.STATES[e["state"]], "approval": e["approval"],
            "approval_label": dom.APPROVALS.get(e["approval"] or "", None), "changed": e["changed"],
            "issued_at": e["issued_at"], "created_at": e["created_at"], "created_by": e["created_by"],
            "type": d["type"], "type_label": dom.TYPES[d["type"]], "item": d["item"]["name"] or d["item"]["code"],
            "issued_on": d["issued_on"], "valid_until": d["valid_until"],
            "workplace": (d.get("issuer") or {}).get("workplace"), "issuer": (d.get("issuer") or {}).get("name"),
            "actions": dom.available_actions(e["state"], e["approval"])}
    if detail:
        pending = [h for h in e["history"] if h.get("pending")]
        state, approval = e["state"], e["approval"]
        for h in pending:  # simulátor nabízí události navazující na již čekající
            try:
                state, approval = dom.external_event(state, approval, h["actor"], h["event"])
            except dom.TransitionError:
                break
        sim = dom.possible_events(state, approval) if get_settings().erecept_provider != "sukl" and e["number"] else []
        base |= {"doc": d, "history": e["history"], "pending_events": len(pending), "sim_events": sim,
                 "patient_display": _view(e["patient_id"]).display}
    return base


def _get(epk_id: int) -> dict:
    e = store.get_epoukaz(epk_id)
    if not e:
        raise HTTPException(404, "epoukaz_not_found")
    return e


def _fhir(e: dict) -> str:
    """DeviceRequest podle stavu poukazu. Bez FHIR → outbox (dosype ho health)."""
    d = e["doc"]
    status = {"rozpracovany": "draft", "zruseny": "revoked", "plne_vydany": "completed"}.get(e["state"], "active")
    if e["approval"] == "zamitnuty":
        status = "revoked"
    rid = d.get("fhir_id") or f"{e['patient_id']}-epk-{e['id']}"
    item = d["item"]
    res = {"resourceType": "DeviceRequest", "id": rid, "status": status, "intent": "order",
           "codeCodeableConcept": {"coding": [{"system": CS_ITEM, "code": item.get("code") or "?",
                                               "display": item.get("name") or ""}], "text": item.get("name") or ""},
           "subject": {"reference": f"Patient/{e['patient_id']}"}, "authoredOn": e["issued_at"] or e["created_at"],
           "requester": {"display": (d.get("issuer") or {}).get("name") or e["created_by"] or "personál"},
           "identifier": [{"system": SID, "value": e["number"]}] if e["number"] else [],
           "parameter": [{"code": {"text": "počet"}, "valueQuantity": {"value": item.get("qty") or 1}},
                         {"code": {"text": "stav ePoukazu"}, "valueCodeableConcept": {"text": dom.STATES[e["state"]]}}]
           + ([{"code": {"text": "stav schválení"},
                "valueCodeableConcept": {"text": dom.APPROVALS[e["approval"]]}}] if e["approval"] else [])
           + ([{"code": {"text": "velikost"}, "valueCodeableConcept": {"text": item["size"]}}]
              if item.get("size") else []),
           "note": [{"text": t} for t in (d.get("justification"), d.get("note")) if t]}
    client = FhirClient()
    try:
        client.transaction([res])
        datastore.invalidate()
        return "fhir"
    except (FhirError, httpx.HTTPError) as exc:
        store.add_outbox("fhir-transaction", [res], error=str(exc)[:500])
        return "outbox"
    finally:
        client.close()


NOTIFY_TEXT = {
    "issued": "SomnoFlow: byl vám vystaven ePoukaz č. {n} na pomůcku. {tail}",
    "approved": "SomnoFlow: váš ePoukaz č. {n} byl schválen pojišťovnou. Můžete jej předložit ve výdejně.",
    "rejected": "SomnoFlow: váš ePoukaz č. {n} pojišťovna neschválila. Ozvěte se prosím spánkové ambulanci{c}.",
}


def _notify(e: dict, event: str) -> dict:
    """SMS pacientovi (Notifikace = SMS), každá událost poukazu nejvýš jednou. E-mail zatím není nastavený."""
    channel = (e["doc"].get("patient") or {}).get("notify")
    if channel is None:
        return {"status": "not_requested"}
    if channel == "EMAIL":
        return {"status": "email_not_configured"}
    if store.notification_sent(e["patient_id"], f"epoukaz_{event}", str(e["id"])):
        return {"status": "already_sent"}
    s = get_settings()
    tail = ("Poukaz vyžaduje schválení pojišťovnou, vyčkejte na další zprávu." if e["approval"] == "ke_schvaleni"
            else "Můžete jej předložit ve výdejně, stačí číslo poukazu.")
    contact = f" na tel. {s.ambulance_phone}" if s.ambulance_phone else ""
    text = NOTIFY_TEXT[event].format(n=e["number"], tail=tail, c=contact)
    r = sms.send_to_patient(e["patient_id"], _view(e["patient_id"]).display, text, f"epk-{e['id']}-{event}")
    if r.ok:
        store.log_notification(e["patient_id"], f"epoukaz_{event}", str(e["id"]), r.provider)
    return {"status": r.status, "provider": r.provider}


# --- předvyplnění z dat pacienta a z historie objednávek

def build_doc(pid: str, code: str, qty: int | None = None, size: str | None = None, justification: str | None = None,
              signed_by: str | None = None) -> dict:
    """Koncept poukazu pro jednu položku, předvyplněný z dat pacienta a z minulých objednávek."""
    if code not in rules.ITEMS:
        raise HTTPException(422, "unknown_item")
    v = _view(pid)
    spec, last = rules.ITEMS[code], order_history.last_by_item(pid).get(code)
    doc = dom.default_document(v.today)
    dg = v.detail().get("dg")
    contact = store.get_contact(pid)
    doc["item"] |= {"code": code, "name": spec["label"], "qty": qty or 1,
                    "size": size or (last["size"] if code == "maska" and last else None)}
    doc["diagnosis"] = {"code": dg["code"], "name": dg.get("text")} if dg else {"code": None, "name": None}
    doc["justification"] = justification or _justification(v)
    # přístroj schvaluje pojišťovna, komponenty podle nároku ne (návrh, ověřit u zadavatelky: docs/21)
    doc["needs_approval"] = code == "pristroj"
    if doc["needs_approval"]:
        doc["request_spec"] = f"{spec['label']}, přístroj z {last['date'] if last else 'údaj chybí'}"
        doc["needs_dispensary_documents"] = False
    doc["patient"]["notify"] = "SMS" if contact else None
    doc["issuer"] = {"name": signed_by, "specialty": "spánková medicína (údaj ověřit)",
                     "workplace": "Spánkové centrum FN Brno"}
    return doc


@router.get("/patients/{pid}/epoukaz-draft")
def draft(pid: str, code: str = "maska") -> dict:
    """Koncept jednoho poukazu a údaje pro editor (panel Pacient, historie položky)."""
    v = _view(pid)
    doc = build_doc(pid, code)
    contact = store.get_contact(pid)
    return {"doc": doc, "patient": {"id": pid, "display": v.display,
                                    "phone_masked": sms.mask_phone(contact["phone"]) if contact else None,
                                    "has_consent": contact is not None, "email": None,
                                    "insurer": "doplní konektor z NIS při vystavení", "rc": "doplní konektor z NIS"},
            "last": order_history.last_by_item(pid).get(code), "types": dom.TYPES, "reimbursement": dom.REIMBURSEMENT}


@router.get("/patients/{pid}/order-history")
def history(pid: str) -> dict:
    """Co se pacientovi objednávalo: poslední objednávka každé položky, nárok a doporučení, co objednat teď."""
    v = _view(pid)
    ent = v.detail().get("entitlements") or {}
    last = order_history.last_by_item(pid)
    items = []
    for code, spec in rules.ITEMS.items():
        e = ent.get(code) if spec["component"] else None
        items.append({"code": code, "label": spec["label"], "last": last.get(code),
                      "due": e["due"] if e else None, "entitled_now": e["entitled_now"] if e else None,
                      "suggested": bool(e and e["entitled_now"]),
                      "size": last[code]["size"] if code in last and last[code].get("size") else None})
    return {"patient_id": pid, "items": items, "timeline": order_history.timeline(pid)}


# --- editor

class DocIn(BaseModel):
    patient_id: str
    doc: dict
    signed_by: str = Field(default="personál", max_length=80)


def _check_doc(pid: str, doc: dict) -> None:
    _view(pid)
    errs = dom.validate(doc)
    if errs:
        raise HTTPException(422, {"error": "invalid_form", "errors": errs})


@router.post("/epoukaz")
def create(body: DocIn) -> dict:
    """Uložit: poukaz ve stavu Rozpracovaný (nemá číslo, nebyl předán do centrálního úložiště)."""
    _check_doc(body.patient_id, body.doc)
    e = store.add_epoukaz(body.patient_id, body.doc, created_by=body.signed_by,
                          history=[_event(body.signed_by, "Poukaz uložen (Rozpracovaný).")])
    return _out(e, detail=True)


@router.put("/epoukaz/{epk_id}")
def update(epk_id: int, body: DocIn) -> dict:
    e = _get(epk_id)
    if e["state"] != "rozpracovany":
        raise HTTPException(409, "only_draft_editable")
    _check_doc(e["patient_id"], body.doc)
    hist = [*e["history"], _event(body.signed_by, "Poukaz upraven a uložen.")]
    return _out(store.save_epoukaz(epk_id, doc=body.doc, history=hist), detail=True)


class IssueIn(BaseModel):
    acknowledged: list[str] = Field(default_factory=list)  # klíče výstrah potvrzených „Beru na vědomí“
    signed_by: str = Field(default="personál", max_length=80)


def issue(e: dict, acknowledged: list[str], signed_by: str) -> dict:
    """Vystavit: formulář + potvrzené výstrahy → předání do centrálního úložiště → stavy podle manuálu."""
    if e["state"] != "rozpracovany":
        raise HTTPException(409, "already_issued")
    pid, doc = e["patient_id"], e["doc"]
    _check_doc(pid, doc)
    item = doc["item"]
    warnings = rules.check([{"code": item["code"], "qty": item["qty"], "size": item.get("size")}], _context(_view(pid)))
    if any(w["code"] in ("empty", "unknown_item", "qty_invalid") for w in warnings):
        raise HTTPException(422, {"error": "invalid_order", "warnings": warnings})
    missing = rules.unacknowledged(warnings, acknowledged)
    if missing:
        raise HTTPException(409, {"error": "unacknowledged_warnings", "warnings": missing})
    result = get_connector().send({"type": "ePoukaz", "poukaz": doc, "prescriber": signed_by,
                                   "patient": {"pseudonym": pid, "identity": "doplní konektor z NIS"}})
    if result.status != "sent":
        raise HTTPException(503, {"error": "erecept_" + result.status, "detail": result.detail})
    state, approval = dom.on_issue(doc)
    doc = {**doc, "acknowledged": acknowledged, "warnings": warnings}
    hist = [*e["history"], _event(signed_by, f"Vystaven, číslo {result.external_id}: {dom.STATES[state]}, "
                                              f"{dom.APPROVALS[approval]}.")]
    e = store.save_epoukaz(e["id"], doc=doc, state=state, approval=approval, number=result.external_id,
                           issued_at=_now(), history=hist)
    store.save_epoukaz(e["id"], doc={**doc, "fhir_id": doc.get("fhir_id") or f"{pid}-epk-{e['id']}"})
    e = _get(e["id"])
    out = _out(e, detail=True)
    out["stored"] = _fhir(e)
    out["sms"] = _notify(e, "issued")
    out["provider"] = result.provider
    return out


@router.post("/epoukaz/{epk_id}/vystavit")
def vystavit(epk_id: int, body: IssueIn) -> dict:
    return issue(_get(epk_id), body.acknowledged, body.signed_by)


class ActionIn(BaseModel):
    action: str
    signed_by: str = Field(default="personál", max_length=80)
    note: str | None = Field(default=None, max_length=300)


ACTION_TEXT = {"storno": "Storno (zrušeno předepisujícím)", "vyzadat_podklady": "Vyžádány podklady z výdejny",
               "podklady_dodany": "Podklady dodány", "schvaleno_zp": "Schváleno ZP", "zamitnuto_zp": "Zamítnuto ZP"}


@router.post("/epoukaz/{epk_id}/akce")
def action(epk_id: int, body: ActionIn) -> dict:
    e = _get(epk_id)
    if body.action not in ACTION_TEXT:
        raise HTTPException(422, "unknown_action")
    try:
        state, approval = dom.doctor_action(e["state"], e["approval"], body.action)
    except dom.TransitionError as exc:
        raise HTTPException(409, str(exc)) from None
    hist = [*e["history"], _event(body.signed_by, ACTION_TEXT[body.action] + (f": {body.note}" if body.note else "."))]
    e = store.save_epoukaz(epk_id, state=state, approval=approval, history=hist)
    out = _out(e, detail=True)
    out["stored"] = _fhir(e) if e["number"] else "not_issued"
    if body.action in ("schvaleno_zp", "zamitnuto_zp"):
        out["sms"] = _notify(e, "approved" if body.action == "schvaleno_zp" else "rejected")
    return out


# --- browser, přehled, změny

@router.get("/epoukaz")
def browser(patient_id: str, date_from: str | None = Query(default=None, alias="from"),
            date_to: str | None = Query(default=None, alias="to"), types: str = "") -> list[dict]:
    """Browser v kontextu pacienta: vystavené poukazy od nejnovějšího."""
    rows = store.list_epoukaz(patient_id, date_from, date_to)
    wanted = {t for t in types.split(",") if t}
    return [_out(e) for e in rows if not wanted or e["doc"]["type"] in wanted]


@router.get("/epoukaz/prehled")
def overview(date_from: str | None = Query(default=None, alias="from"),
             date_to: str | None = Query(default=None, alias="to"), types: str = "", user: str = "",
             workplace: str = "", only_changes: bool = False) -> list[dict]:
    """ePoukaz Přehled: všechny poukazy bez kontextu pacienta, s filtry; „Změna“ = ke zpracování lékařem."""
    wanted = {t for t in types.split(",") if t}
    rows = []
    for e in store.list_epoukaz(None, date_from, date_to, only_changes):
        d = e["doc"]
        if wanted and d["type"] not in wanted:
            continue
        if user and user.lower() not in ((d.get("issuer") or {}).get("name") or e["created_by"] or "").lower():
            continue
        if workplace and workplace.lower() not in ((d.get("issuer") or {}).get("workplace") or "").lower():
            continue
        rows.append({**_out(e), "patient_display": _view(e["patient_id"]).display})
    return rows


@router.get("/epoukaz/{epk_id}")
def detail(epk_id: int, open: bool = False) -> dict:
    """Detail poukazu. `open=true` (proklik z přehledu) načte změny poukazu a zruší příznak Změna (NacistPoukaz)."""
    e = _get(epk_id)
    if open and e["changed"]:
        e = store.save_epoukaz(epk_id, changed=False)
    return _out(e, detail=True)


@router.post("/epoukaz/nacist-zmeny")
def load_changes() -> dict:
    """Načíst změny (SeznamPoukazuZmena): zpracuje čekající události výdejny a pojišťovny.
    V simulátoru čte události z `POST /sim/epoukaz/{id}/event`; se skutečným SÚKL zatím není napojeno."""
    if get_settings().erecept_provider == "sukl":
        raise HTTPException(503, {"error": "erecept_not_configured",
                                  "detail": "Načtení změn ze SÚKL zatím není implementováno (docs/25 §4)."})
    applied, changed_ids = 0, []
    for e in store.list_epoukaz():
        pend = [h for h in e["history"] if h.get("pending")]
        if not pend:
            continue
        state, approval, hist = e["state"], e["approval"], []
        for h in e["history"]:
            if not h.get("pending"):
                hist.append(h)
                continue
            try:
                state, approval = dom.external_event(state, approval, h["actor"], h["event"])
                hist.append({**{k: v for k, v in h.items() if k != "pending"}, "applied_at": _now()})
                applied += 1
            except dom.TransitionError as exc:
                hist.append({**{k: v for k, v in h.items() if k != "pending"}, "rejected": str(exc)})
        e2 = store.save_epoukaz(e["id"], state=state, approval=approval, changed=True, history=hist)
        _fhir(e2)
        changed_ids.append(e["id"])
    return {"events_applied": applied, "changed": changed_ids}


class SimEvent(BaseModel):
    actor: str  # zp | vydejna
    event: str
    note: str | None = Field(default=None, max_length=300)


EVENT_TEXT = {"prevzato": "pojišťovna převzala poukaz", "dozadani": "pojišťovna dožaduje informace",
              "schvaleno": "pojišťovna schválila", "zamitnuto": "pojišťovna zamítla",
              "podklady_pripravuji": "výdejna připravuje podklady", "podklady_dodala": "výdejna dodala podklady",
              "pripravuje": "výdejna připravuje zdravotnický prostředek", "castecne": "výdejna vydala část",
              "plne": "výdejna vydala vše", "nedokonceny": "výdej nedokončen"}


@router.post("/sim/epoukaz/{epk_id}/event")
def sim_event(epk_id: int, body: SimEvent) -> dict:
    """Simulátor druhé strany: zařadí událost výdejny nebo pojišťovny; projeví se až po „Načíst změny“."""
    e = _get(epk_id)
    state, approval = e["state"], e["approval"]
    if e["state"] == "rozpracovany":
        raise HTTPException(409, "not_issued")
    try:  # ověří, že událost po již čekajících dává smysl
        for h in e["history"]:
            if h.get("pending"):
                state, approval = dom.external_event(state, approval, h["actor"], h["event"])
        dom.external_event(state, approval, body.actor, body.event)
    except dom.TransitionError as exc:
        raise HTTPException(409, str(exc)) from None
    who = "zdravotní pojišťovna" if body.actor == "zp" else "výdejna"
    ev = _event(who, EVENT_TEXT.get(body.event, body.event) + (f": {body.note}" if body.note else ""),
                actor=body.actor, event=body.event, pending=True)
    return {"queued": True, "event": ev, "poukaz": _out(store.save_epoukaz(epk_id, history=[*e["history"], ev]))}


def default_valid_until(today: date) -> str:
    return (today + timedelta(days=dom.DEFAULT_VALIDITY_DAYS)).isoformat()
