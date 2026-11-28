"""Objednávky pomůcek přes eRecept/ePoukaz (docs/25): kontrola, zda objednávka dává smysl.

Deterministická pravidla (žádné LLM). Každá výstraha se musí potvrdit („Beru na vědomí“), jinak objednávku nejde
odeslat; potvrzení se uloží k objednávce. Výstraha neblokuje natrvalo: sestra/lékař může mít důvod (rozbitá maska).
Pravidla nároků: docs/05 §4.6 (maska, filtry, hadice 1× ročně; zvlhčovač 1× za 2 roky; přístroj po 4 letech).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

ITEMS: dict[str, dict] = {
    "maska": {"label": "maska", "max_qty": 1, "component": True},
    "filtry": {"label": "filtry", "max_qty": 1, "component": True},  # 1 balení
    "hadice": {"label": "hadice", "max_qty": 1, "component": True},
    "zvlhcovac": {"label": "zvlhčovač (komora)", "max_qty": 1, "component": True},
    "pristroj": {"label": "PAP přístroj", "max_qty": 1, "component": False},
}
MASK_SIZES = ("XS", "S", "M", "L", "XL")
DEVICE_RENEWAL_YEARS = 4
DUPLICATE_WINDOW_DAYS = 60
SEVERITY_ORDER = {"high": 0, "medium": 1, "low": 2}


@dataclass(frozen=True)
class OrderContext:
    """Co o pacientovi víme z FHIR v okamžiku objednávky."""
    today: date
    has_diagnosis: bool                      # G47.3 v záznamu
    device_issued: date | None               # výdej PAP přístroje
    entitlements: dict[str, dict]            # {kód: {"entitled_now": bool, "due": "YYYY-MM-DD"}}
    humidifier_used: bool | None             # z nočních dat přístroje; None = neznámo
    adherence_pct: float | None              # noci ≥ 4 h za 30 dní
    adherence_category: str | None           # good | risk | poor
    recent_orders: tuple[dict, ...] = ()     # [{"created_at": ISO, "items": [{"code", "qty"}]}]


def _w(code: str, severity: str, text: str, item: str | None = None) -> dict:
    key = f"{code}:{item}" if item else code  # klíč pro potvrzení: jedna výstraha = jedno „Beru na vědomí“
    return {"key": key, "code": code, "severity": severity, "item": item, "text": text}


def _cz(d: str | date) -> str:
    x = d if isinstance(d, date) else date.fromisoformat(str(d)[:10])
    return f"{x.day}. {x.month}. {x.year}"


def check(items: list[dict], ctx: OrderContext) -> list[dict]:
    """Výstrahy k objednávce. items = [{"code": "maska", "qty": 1, "size": "M"?}]. Prázdný seznam = vše v pořádku."""
    out: list[dict] = []
    codes = [i["code"] for i in items]
    components = [c for c in codes if ITEMS.get(c, {}).get("component")]

    if not items:
        return [_w("empty", "high", "Objednávka neobsahuje žádnou položku.")]
    for c in codes:
        if c not in ITEMS:
            out.append(_w("unknown_item", "high", f"Neznámá položka „{c}“.", c))
    if len(set(codes)) != len(codes):
        out.append(_w("duplicate_item", "medium", "Stejná položka je v objednávce vícekrát."))

    if not ctx.has_diagnosis:
        out.append(_w("missing_diagnosis", "high",
                      "V záznamu chybí diagnóza G47.3 (obstrukční spánková apnoe), pojišťovna poukaz nemusí uhradit."))

    if components and ctx.device_issued is None:
        out.append(_w("no_pap_device", "high",
                      "Pacient nemá v záznamu PAP přístroj, komponenty by neměl k čemu použít."))

    for i in items:
        c, qty = i["code"], int(i.get("qty") or 1)
        spec = ITEMS.get(c)
        if not spec:
            continue
        if qty < 1:
            out.append(_w("qty_invalid", "high", f"{spec['label']}: počet musí být alespoň 1.", c))
        elif qty > spec["max_qty"]:
            out.append(_w("qty_over_limit", "medium",
                          f"{spec['label']}: {qty} ks, obvykle se předepisuje {spec['max_qty']} ks najednou.", c))
        if spec["component"] and ctx.device_issued is not None:
            ent = ctx.entitlements.get(c) or {}
            if ent and not ent.get("entitled_now"):
                out.append(_w("not_entitled", "medium",
                              f"{spec['label']}: nárok vznikne až {_cz(ent['due'])} (docs/05 §4.6). "
                              "Bez nároku si pacient pomůcku hradí sám.", c))
        if c == "maska" and not i.get("size"):
            out.append(_w("mask_size_missing", "low", "Maska: není uvedena velikost.", c))
        if c == "zvlhcovac" and ctx.humidifier_used is False:
            out.append(_w("humidifier_unused", "medium",
                          "Zvlhčovač: přístroj podle nočních dat zvlhčovač nepoužívá. Ověřte, zda ho pacient má.", c))
        if c == "pristroj" and ctx.device_issued is not None:
            age_years = (ctx.today - ctx.device_issued).days / 365.25
            if age_years < DEVICE_RENEWAL_YEARS:
                out.append(_w("device_too_new", "high",
                              f"PAP přístroj: pacient má přístroj od {_cz(ctx.device_issued)}, nový obvykle až po "
                              f"{DEVICE_RENEWAL_YEARS} letech (docs/05 §4.6).", c))

    since = ctx.today - timedelta(days=DUPLICATE_WINDOW_DAYS)
    for o in ctx.recent_orders:
        when = date.fromisoformat(o["created_at"][:10])
        if when < since:
            continue
        for prev in o["items"]:
            if prev["code"] in codes:
                out.append(_w("ordered_recently", "medium",
                              f"{ITEMS.get(prev['code'], {}).get('label', prev['code'])}: stejná položka už byla "
                              f"objednána {_cz(when)}.", prev["code"]))

    if components and ctx.adherence_category == "poor" and ctx.adherence_pct is not None:
        out.append(_w("low_adherence", "medium",
                      f"Adherence za 30 dní je {ctx.adherence_pct:.0f} % nocí ≥ 4 h. Před předpisem ověřte, "
                      "zda pacient přístroj používá."))

    seen: set[str] = set()
    uniq = [w for w in out if not (w["key"] in seen or seen.add(w["key"]))]
    return sorted(uniq, key=lambda w: (SEVERITY_ORDER[w["severity"]], w["key"]))


def unacknowledged(warnings: list[dict], acknowledged: list[str]) -> list[dict]:
    ack = set(acknowledged)
    return [w for w in warnings if w["key"] not in ack]
