"""Historie objednávek pomůcek pacienta (docs/25 §8): co se naposledy objednalo, kdy, v jaké velikosti a na jaký poukaz.

Z ní se předvyplňuje nová objednávka (velikost masky, co už je objednané, kdy vzniká další nárok) a podle ní se
počítají nároky na komponenty (`component_entitlements` dostává datum posledního objednání místo data výdeje přístroje).
Počítají se poukazy, které nejsou rozpracované, zrušené, zamítnuté ani nedokončené (tam pomůcka nebyla pacientovi dána).
"""

from __future__ import annotations

from datetime import date

from app import store

NOT_COUNTED_STATES = {"rozpracovany", "zruseny", "nedokonceny_vydej"}
NOT_COUNTED_APPROVAL = {"zamitnuty"}


def _events(patient_id: str) -> list[dict]:
    """Jednotlivé objednané položky z poukazů (a starších objednávek bez poukazu), nejnovější první."""
    out = []
    linked: set[str] = set()
    for e in store.list_epoukaz(patient_id):
        if e.get("order_id"):
            linked.add(e["order_id"])
        if e["state"] in NOT_COUNTED_STATES or e["approval"] in NOT_COUNTED_APPROVAL:
            continue
        doc, item = e["doc"], e["doc"]["item"]
        out.append({"code": item.get("code"), "date": (doc.get("issued_on") or e["created_at"])[:10],
                    "qty": int(item.get("qty") or 1), "size": item.get("size"), "number": e.get("number"),
                    "epoukaz_id": e["id"], "state": e["state"], "approval": e["approval"]})
    for o in store.list_orders(patient_id, limit=200):  # objednávky vzniklé před zavedením poukazů
        if o["id"] in linked:
            continue
        for i in o["items"]:
            out.append({"code": i["code"], "date": o["created_at"][:10], "qty": int(i.get("qty") or 1),
                        "size": i.get("size"), "number": o.get("external_id"), "epoukaz_id": None,
                        "state": "predepsany", "approval": "nevyzaduje"})
    return sorted([x for x in out if x["code"]], key=lambda x: (x["date"], x["epoukaz_id"] or 0), reverse=True)


def last_by_item(patient_id: str) -> dict[str, dict]:
    """Poslední objednávka každé položky: {"maska": {"date", "qty", "size", "number", "state"}, ...}."""
    out: dict[str, dict] = {}
    for ev in _events(patient_id):
        out.setdefault(ev["code"], ev)
    return out


def last_issued(patient_id: str) -> dict[str, date]:
    """Pro výpočet nároků: kdy byla komponenta naposledy objednána."""
    return {code: date.fromisoformat(ev["date"]) for code, ev in last_by_item(patient_id).items()}


def timeline(patient_id: str, limit: int = 30) -> list[dict]:
    return _events(patient_id)[:limit]
