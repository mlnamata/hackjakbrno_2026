"""Objednávky pomůcek přes eRecept / ePoukaz (docs/25).

Sestra nevyplňuje dlouhou žádost: koncept se předvyplní z dat pacienta (diagnóza, přístroj, nastavení, adherence,
nároky). Před odesláním proběhne kontrola, zda objednávka dává smysl (app/domain/orders.py). Každou výstrahu musí
personál potvrdit „Beru na vědomí“, jinak server odeslání odmítne (409). Potvrzení se uloží k objednávce i do FHIR.
"""

from __future__ import annotations

from datetime import UTC, date, datetime

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store
from app.connectors.erecept import get_connector
from app.domain import orders as rules
from app.fhir.client import FhirClient, FhirError
from app.services import datastore, order_history
from app.services.patient_view import PatientView

router = APIRouter(tags=["orders"])
CS_ITEM = "https://somnoflow.example.org/fhir/CodeSystem/pap-supply"


def _view(pid: str) -> PatientView:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    return PatientView(data[pid], datastore.demo_today(data))


def _context(v: PatientView) -> rules.OrderContext:
    d = v.detail()
    s = v.pap_summary(30)
    hum = [n["humidifier"] for n in v.nightly(30) if n["humidifier"] is not None]
    return rules.OrderContext(
        today=v.today, has_diagnosis=d.get("dg") is not None, device_issued=v.issued,
        entitlements=d.get("entitlements") or {},
        humidifier_used=(any(bool(h) for h in hum) if hum else None),
        adherence_pct=s["pct_ge4h"] if s else None, adherence_category=s["category"] if s else None,
        recent_orders=tuple({"created_at": ev["date"], "items": [{"code": ev["code"], "qty": ev["qty"]}]}
                            for ev in order_history.timeline(v.id, limit=60)))


def _cz(iso: str | None) -> str:
    if not iso:
        return "údaj chybí"
    x = date.fromisoformat(iso[:10])
    return f"{x.day}. {x.month}. {x.year}"


def _justification(v: PatientView) -> str:
    """Odůvodnění žádosti z dat (deterministicky, chybějící údaj = „údaj chybí“)."""
    d = v.detail()
    dev, s = d.get("device"), v.pap_summary(30)
    dg = d.get("dg")
    parts = [f"Diagnóza: {dg['code']} {dg['text'] or ''}".strip() if dg else "Diagnóza: údaj chybí."]
    if dev:
        settings = ", ".join(f"{k} {val}" for k, val in dev["settings"].items()) or "údaj chybí"
        parts.append(f"PAP terapie od {_cz(dev['issued'])}, přístroj {dev['manufacturer']} {dev['model']}, "
                     f"režim {dev['mode']}, nastavení: {settings}.")
    else:
        parts.append("PAP přístroj: údaj chybí.")
    if s:
        ahi = "údaj chybí" if s["ahi_mean"] is None else f"{s['ahi_mean']:.1f}".replace(".", ",") + "/h"
        parts.append(f"Adherence za 30 dní: {s['pct_ge4h']:.0f} % nocí ≥ 4 h, reziduální AHI {ahi}.")
    parts.append("Výměna komponent podle nároku (maska, filtry, hadice 1× ročně, zvlhčovač 1× za 2 roky).")
    return " ".join(p if p.endswith(".") else p + "." for p in parts)


@router.get("/patients/{pid}/order-draft")
def draft(pid: str) -> dict:
    """Předvyplněná objednávka: položky s nárokem jsou předvybrané, odůvodnění je hotové z dat."""
    v = _view(pid)
    ent = v.detail().get("entitlements") or {}
    last = order_history.last_by_item(pid)
    items = [{"code": c, "label": spec["label"], "max_qty": spec["max_qty"], "component": spec["component"],
              "last": last.get(c), "last_size": (last.get(c) or {}).get("size"),
              "entitled_now": bool(ent.get(c, {}).get("entitled_now")) if spec["component"] else None,
              "due": ent.get(c, {}).get("due") if spec["component"] else None,
              "suggested": bool(spec["component"] and ent.get(c, {}).get("entitled_now"))}
             for c, spec in rules.ITEMS.items()]
    d = v.detail()
    return {"patient_id": v.id, "patient_display": v.display, "items": items, "mask_sizes": list(rules.MASK_SIZES),
            "diagnosis": d.get("dg"), "device": d.get("device"), "justification": _justification(v),
            "provider": get_connector().name, "orders": store.list_orders(v.id, limit=10),
            "history": order_history.timeline(v.id, limit=20)}


class Item(BaseModel):
    code: str
    qty: int = 1
    size: str | None = None


class CheckIn(BaseModel):
    patient_id: str
    items: list[Item]


@router.post("/orders/check")
def check(body: CheckIn) -> dict:
    v = _view(body.patient_id)
    return {"warnings": rules.check([i.model_dump() for i in body.items], _context(v))}


class OrderIn(CheckIn):
    acknowledged: list[str] = Field(default_factory=list)  # klíče výstrah potvrzených „Beru na vědomí“
    justification: str | None = Field(default=None, max_length=2000)
    signed_by: str = Field(default="personál", max_length=80)
    request_id: int | None = None  # žádost pacienta o pomůcky (#64), po odeslání se označí jako připravená


def _fhir(order: dict) -> str:
    """Každá položka = DeviceRequest; potvrzené výstrahy v poznámce. Bez FHIR → outbox (dosype ho health)."""
    acks = "; ".join(f"{w['text']} (potvrzeno)" for w in order["warnings"]) or "bez výstrah"
    res = [{"resourceType": "DeviceRequest", "id": f"{order['id']}-{i['code']}", "status": "active", "intent": "order",
            "codeCodeableConcept": {"coding": [{"system": CS_ITEM, "code": i["code"], "display": i["label"]}],
                                    "text": i["label"]},
            "subject": {"reference": f"Patient/{order['patient_id']}"}, "authoredOn": order["created_at"],
            "requester": {"display": order["created_by"]},
            "identifier": [{"system": "https://somnoflow.example.org/fhir/sid/epoukaz", "value": order["external_id"]}],
            "parameter": [{"code": {"text": "počet"}, "valueQuantity": {"value": i["qty"]}}]
            + ([{"code": {"text": "velikost"}, "valueCodeableConcept": {"text": i["size"]}}] if i.get("size") else []),
            "note": [{"text": order["justification"]}, {"text": f"Výstrahy: {acks}"}]} for i in order["items"]]
    client = FhirClient()
    try:
        client.transaction(res)
        datastore.invalidate()
        return "fhir"
    except (FhirError, httpx.HTTPError) as e:
        store.add_outbox("fhir-transaction", res, error=str(e)[:500])
        return "outbox"
    finally:
        client.close()


def send_order(v: PatientView, items: list[dict], acknowledged: list[str], justification: str | None = None,
               signed_by: str = "personál", request_id: int | None = None) -> dict:
    """Kontrola → povinné potvrzení výstrah → odeslání ePoukazu → zápis (FHIR + historie). Sdílí ho i předpis
    z katalogu pomůcek (routers/products.py), aby žádná cesta neobešla kontrolu."""
    warnings = rules.check(items, _context(v))
    if any(w["code"] in ("empty", "unknown_item", "qty_invalid") for w in warnings):
        raise HTTPException(422, {"error": "invalid_order", "warnings": warnings})
    missing = rules.unacknowledged(warnings, acknowledged)
    if missing:  # bez „Beru na vědomí“ u každé výstrahy se nic neodešle
        raise HTTPException(409, {"error": "unacknowledged_warnings", "warnings": missing})

    # Podle AMIS*HD jeden ePoukaz = jeden zdravotnický prostředek: každá položka dostane vlastní poukaz (docs/25 §7).
    from app.routers import epoukaz as epk  # pozdní import, modul poukazů sám čte z tohoto souboru

    now = datetime.now(UTC).isoformat(timespec="seconds")
    prefix = f"{v.id}-ord-{now[:10].replace('-', '')}-"
    order_id = f"{prefix}{store.count_orders(prefix) + 1:02d}"
    lines = [{**i, "label": i.get("label") or rules.ITEMS[i["code"]]["label"]} for i in items]
    justification = (justification or "").strip() or _justification(v)
    poukazy, provider, stored = [], "sim", "fhir"
    for line in lines:
        doc = epk.build_doc(v.id, line["code"], int(line.get("qty") or 1), line.get("size"), justification, signed_by)
        doc["fhir_id"] = f"{order_id}-{line['code']}"
        if poukazy:  # pacient dostane jednu SMS za celou objednávku, ne jednu na každou položku
            doc["patient"]["notify"] = None
        e = store.add_epoukaz(v.id, doc, created_by=signed_by, order_id=order_id,
                              history=[epk._event(signed_by, "Poukaz vytvořen z objednávky pomůcek.")])
        res = epk.issue(e, acknowledged, signed_by)
        poukazy.append({"id": res["id"], "number": res["number"], "code": line["code"], "label": line["label"],
                        "state": res["state"], "approval": res["approval"]})
        provider, stored = res["provider"], ("outbox" if "outbox" in (stored, res["stored"]) else "fhir")
    order = {"id": order_id, "patient_id": v.id, "patient_display": v.display, "created_at": now,
             "created_by": signed_by, "items": lines, "justification": justification, "warnings": warnings,
             "acknowledged": acknowledged, "provider": provider, "external_id": poukazy[0]["number"],
             "status": "sent", "detail": "Simulace: nic neodešlo mimo systém." if provider == "sim" else "",
             "request_id": request_id, "poukazy": poukazy, "stored": stored}
    store.add_order(order)
    if request_id:
        store.set_component_request_status(request_id, "ready")
    return order


@router.post("/orders")
def create(body: OrderIn) -> dict:
    return send_order(_view(body.patient_id), [i.model_dump() for i in body.items], body.acknowledged,
                      body.justification, body.signed_by, body.request_id)


@router.get("/patients/{pid}/orders")
def list_for_patient(pid: str) -> list[dict]:
    return store.list_orders(pid, limit=50)


@router.get("/orders")
def recent(limit: int = 20) -> list[dict]:
    return store.list_orders(limit=max(1, min(limit, 100)))
