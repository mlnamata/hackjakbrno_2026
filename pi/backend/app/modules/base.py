"""Popis modulu dlouhodobého sledování (docs/30).

Platforma (pacienti, NIS, aplikace, SMS, dotazníky, kalendář, dokumenty, ePoukaz) je společná. Modul dodá jen to,
co je oborové: jaká měření chodí z cloudu přístroje (kódy Observation a jednotky v UCUM), jak se počítá užívání
a jaké jsou prahy pro nálezy. Všechny prahy mají uvedený zdroj a stav ověření; neověřené jsou v UI označené.

Data jednoho dne/noci = Observation `{pid}-{day_code}-{yyyymmdd}` s komponentami podle `metrics`
(stejný tvar jako PAP noci, docs/05 §2), takže konektor cloudu jen mapuje hodnoty na tyto kódy.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, timedelta


@dataclass(frozen=True)
class Metric:
    code: str
    label: str
    unit: str  # UCUM


@dataclass(frozen=True)
class Threshold:
    """Nález nad průměrem metriky za období: `op` je "<" nebo ">"."""
    code: str
    metric: str
    op: str
    value: float
    severity: str
    text: str            # „{value}“ se nahradí naměřenou hodnotou
    source: str
    verified: bool = False  # False = návrh, ověřit u odborníka


@dataclass(frozen=True)
class Module:
    id: str
    label: str
    description: str
    day_code: str                    # kód Observation jednoho dne/noci
    usage_metric: str                # metrika užívání v hodinách
    min_hours: float                 # den/noc se počítá jako „užíváno“ od tohoto počtu hodin
    good_pct: float                  # dobrá adherence od % dnů ≥ min_hours
    metrics: tuple[Metric, ...]
    thresholds: tuple[Threshold, ...] = ()
    adherence_source: str = ""
    adherence_verified: bool = False
    clouds: tuple[str, ...] = ()     # cloudy přístrojů, ze kterých konektor bere data
    applies: Callable[[dict], bool] = field(default=lambda res: False)  # má pacient tento modul?


def comp(o: dict, code: str) -> float | None:
    for c in o.get("component", []):
        if c["code"]["coding"][0]["code"] == code:
            return c.get("valueQuantity", {}).get("value")
    return None


def days(res: dict, mod: Module) -> dict[str, dict]:
    obs = [o for o in res.get("Observation", []) if o.get("effectiveDateTime")
           and o.get("code", {}).get("coding") and o["code"]["coding"][0].get("code") == mod.day_code]
    return {o["effectiveDateTime"][:10]: o for o in obs}


def summary(res: dict, mod: Module, today: date, window: int = 30) -> dict:
    """Souhrn za posledních `window` dní: adherence, průměry metrik, řada pro graf a nálezy podle prahů."""
    by_day = days(res, mod)
    if not by_day:
        return {"module": mod.id, "has_data": False, "findings": []}
    start = max(today - timedelta(days=window), date.fromisoformat(min(by_day)))
    win = [start + timedelta(days=i) for i in range((today - start).days)]
    usage = [comp(by_day[d.isoformat()], mod.usage_metric) if d.isoformat() in by_day else None for d in win]
    ok = [u for u in usage if u is not None and u >= mod.min_hours]
    pct = round(100 * len(ok) / len(win), 1) if win else None
    means = {}
    for m in mod.metrics:
        vals = [v for d in win if d.isoformat() in by_day and (v := comp(by_day[d.isoformat()], m.code)) is not None]
        means[m.code] = round(sum(vals) / len(vals), 1) if vals else None
    findings = []
    if pct is not None and pct < mod.good_pct:
        findings.append({"code": "low_adherence", "severity": "medium", "verified": mod.adherence_verified,
                         "text": f"Užívání ≥ {mod.min_hours:g} h jen v {pct:.0f} % dnů (cíl {mod.good_pct:.0f} %).",
                         "source": mod.adherence_source})
    for t in mod.thresholds:
        v = means.get(t.metric)
        if v is not None and (v < t.value if t.op == "<" else v > t.value):
            findings.append({"code": t.code, "severity": t.severity, "verified": t.verified,
                             "text": t.text.format(value=f"{v:g}".replace(".", ",")), "source": t.source})
    return {
        "module": mod.id, "has_data": True, "since": start.isoformat(), "days": len(win),
        "adherence_pct": pct, "adherence_good": pct is not None and pct >= mod.good_pct,
        "means": means,
        "series": [{"date": d.isoformat(), **({m.code: comp(by_day[d.isoformat()], m.code) for m in mod.metrics}
                                              if d.isoformat() in by_day else {})} for d in win],
        "findings": findings,
    }
