"""Deterministická klinická logika spánkové medicíny. Prahy a zdroje: docs/05_FHIR_MODEL.md §4.

Nic z toho nepočítá LLM. Každá funkce má test v tests/test_domain.py.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta

from app.domain import cz

HPA_TO_CMH2O = 1.01972  # 1 hPa = 1,01972 cm H2O


def hpa_to_cmh2o(hpa: float) -> float:
    return round(hpa * HPA_TO_CMH2O, 1)


def ahi_severity(ahi: float | None) -> str | None:
    """Tíže OSA podle AHI dle formuláře FN Brno (Příloha k žádosti o CPAP/BiPAP):
    lehká AHI >5 až 15, střední >15 až 30, těžká >30. AHI ≤ 5 = bez OSA."""
    if ahi is None:
        return None
    if ahi > 30:
        return "severe"
    if ahi > 15:
        return "moderate"
    if ahi > 5:
        return "mild"
    return "none"


SEVERITY_CS = {"none": "bez OSA", "mild": "lehká", "moderate": "střední", "severe": "těžká"}


@dataclass
class Adherence:
    nights_total: int
    nights_used: int
    nights_ge4h: int
    pct_ge4h: float
    avg_usage_h_all: float
    avg_usage_h_used: float
    category: str  # good | risk | poor | insufficient (po omluvených nocích < 7 nocí v okně)
    compliant: bool | None  # None = nelze určit (v okně málo nocí po vyřazení omluvených)


# Výchozí prahy (konfigurovatelné): ≥ 4 h/noc v ≥ 70 % nocí = adherence (běžná definice, CMS).
MIN_HOURS = 4.0
GOOD_PCT = 70.0
RISK_PCT = 50.0

# Omluvené noci při nemoci (docs/28 §F4, rozhodnutí majitele 28. 11.; NÁVRH, ověřit se zadavatelkou docs/21):
SICK_MAX_NIGHTS_PER_EPISODE = 14  # krátká nemoc se do plnění plánu nepočítá
SICK_MAX_NIGHTS_PER_YEAR = 30  # strop omluvených nocí za 365 dní (nad něj jen lékař)
SICK_MAX_BACKDATE_DAYS = 7  # nemoc jde zapsat nejvýš 7 dní zpětně
MIN_NIGHTS_AFTER_EXCUSE = 7  # méně nocí v okně po vyřazení = „málo dat“, ne „nedostatečná“


def excused_nights(episodes: list[dict], usage: dict[date, float | None],
                   today: date) -> tuple[set[date], list[dict]]:
    """Které noci jsou omluvené pro nemoc a které epizody překročily 14 nocí (úkol pro lékaře).

    `episodes`: `[{id, date_from: date, date_to: date | None, extended_until: date | None}]`. Noc s užitím ≥ 4 h
    se nikdy neomlouvá (počítá se normálně). Omluva se vztahuje jen na noci před dneškem. Strop za 365 dní se
    počítá chronologicky od nejstarší epizody."""
    excused: set[date] = set()
    long_eps: list[dict] = []
    year_ago = today - timedelta(days=365)
    for ep in sorted(episodes, key=lambda e: e["date_from"]):
        start = ep["date_from"]
        end = min(ep["date_to"] or today - timedelta(days=1), today - timedelta(days=1))
        limit = start + timedelta(days=SICK_MAX_NIGHTS_PER_EPISODE - 1)
        if ep.get("extended_until"):
            limit = max(limit, ep["extended_until"])
        nights = (end - start).days + 1
        if nights > SICK_MAX_NIGHTS_PER_EPISODE and not ep.get("extended_until"):
            long_eps.append({"id": ep.get("id"), "date_from": start.isoformat(), "nights": nights})
        d = start
        while d <= end:
            used_ok = (usage.get(d) or 0) >= MIN_HOURS
            in_year = bool(ep.get("extended_until")) or \
                len([x for x in excused if x > year_ago]) < SICK_MAX_NIGHTS_PER_YEAR
            if not used_ok and d <= limit and in_year:
                excused.add(d)
            d += timedelta(days=1)
    return excused, long_eps


def adherence(usage_hours: list[float | None], excused: list[bool] | None = None) -> Adherence:
    """usage_hours: hodiny užití za každou noc v okně (None/0 = nepoužito). `excused`: noci omluvené pro nemoc
    (docs/28 §F4) z okna vypadnou úplně (ani v čitateli, ani ve jmenovateli)."""
    if excused is not None:
        usage_hours = [h for h, x in zip(usage_hours, excused, strict=True) if not x]
        if len(usage_hours) < MIN_NIGHTS_AFTER_EXCUSE:
            total = len(usage_hours)
            used = [h for h in usage_hours if h]
            return Adherence(total, len(used), len([h for h in used if h >= MIN_HOURS]),
                             round(100 * len([h for h in used if h >= MIN_HOURS]) / total, 1) if total else 0.0,
                             round(sum(used) / total, 2) if total else 0.0,
                             round(sum(used) / len(used), 2) if used else 0.0, "insufficient", None)
    total = len(usage_hours)
    if total == 0:
        raise ValueError("Prázdné okno")
    used = [h for h in usage_hours if h]
    ge4 = [h for h in used if h >= MIN_HOURS]
    pct = round(100 * len(ge4) / total, 1)
    category = "good" if pct >= GOOD_PCT else "risk" if pct >= RISK_PCT else "poor"
    return Adherence(
        nights_total=total,
        nights_used=len(used),
        nights_ge4h=len(ge4),
        pct_ge4h=pct,
        avg_usage_h_all=round(sum(used) / total, 2),
        avg_usage_h_used=round(sum(used) / len(used), 2) if used else 0.0,
        category=category,
        compliant=pct >= GOOD_PCT,
    )


def vzp_signal_code(attends_controls: bool | None, good_cooperation: bool | None) -> tuple[str, str]:
    """Signální kódy VZP (odbornost 999) z přílohy FN Brno k žádosti o CPAP/BiPAP. None = podklad chybí."""
    if attends_controls is None:
        return "nelze určit", "Nelze určit: chybí doklad o kontrolách"
    if not attends_controls:
        return "99977", "Pacient nechodí na kontroly"
    if good_cooperation is None:
        return "nelze určit", "Nelze určit: v okně méně než 7 nocí po vyřazení omluvených"
    if not good_cooperation:
        return "99978", "Pacient chodí na kontroly + není dobrá spolupráce"
    return "99979", "Pacient chodí na kontroly + je dobrá spolupráce"


# Nároky na náhradní komponenty (ze zprávy FN Brno): maska, filtry, hadice 1× ročně; zvlhčovač 1× za 2 roky.
COMPONENT_INTERVAL_MONTHS = {"maska": 12, "filtry": 12, "hadice": 12, "zvlhcovac": 24}


def _add_months(d: date, months: int) -> date:
    y, m = divmod(d.month - 1 + months, 12)
    year, month = d.year + y, m + 1
    day = min(d.day, [31, 29 if year % 4 == 0 and (year % 100 or year % 400 == 0) else 28, 31, 30, 31, 30,
                      31, 31, 30, 31, 30, 31][month - 1])
    return date(year, month, day)


def component_entitlements(device_issued: date, last_issued: dict[str, date], today: date) -> dict[str, dict]:
    """Kdy vzniká nárok na každý komponent. Bez záznamu o výdeji počítá od výdeje přístroje."""
    out = {}
    for comp, months in COMPONENT_INTERVAL_MONTHS.items():
        base = last_issued.get(comp, device_issued)
        due = _add_months(base, months)
        out[comp] = {"due": due.isoformat(), "entitled_now": today >= due}
    return out


# Kontroly pacienta na PAP (MVDr. Pavlacká, 28. 11.): po 3 měsících užívání, pak po roce a po 2 letech od zahájení.
# Na roční kontrole se předepisuje vždy hadice, filtr a maska, na kontrole po 2 letech navíc zvlhčovač.
# ponytail: po 2. roce pokračujeme stejným rytmem (každý rok, sudý rok se zvlhčovačem), odpovídá nárokům
# COMPONENT_INTERVAL_MONTHS. Ověřit se zadavatelkou, pokud má ambulance po 2 letech jiný režim.
VISIT_ITEMS_YEARLY = ["hadice", "filtry", "maska"]
VISIT_MATCH_DAYS = 60  # kontrola v ±60 dnech od plánovaného data se počítá jako splněná


def pap_visit_plan(therapy_start: date, today: date, visits: list[date] | None = None,
                   horizon_months: int = 12) -> list[dict]:
    """Plán kontrol od zahájení PAP: 3 měsíce, 1 rok, 2 roky, dál každý rok, nejdál `horizon_months` po dnešku.

    `visits` = data uskutečněných kontrol; stav položky je done (kontrola v ±60 dnech), missed (prošlá bez
    kontroly), next (první budoucí nebo právě probíhající) nebo planned."""
    visits = visits or []
    out: list[dict] = []
    months, limit = 3, _add_months(today, horizon_months)
    while True:
        due = _add_months(therapy_start, months)
        if due > limit and out:
            break
        years = months // 12
        items = [] if months < 12 else VISIT_ITEMS_YEARLY + (["zvlhcovac"] if years % 2 == 0 else [])
        label = ("Kontrola po 3 měsících" if months == 3 else "Roční kontrola" if years == 1
                 else f"Kontrola po {years} letech")
        done = any(abs((v - due).days) <= VISIT_MATCH_DAYS for v in visits)
        status = "done" if done else "missed" if (today - due).days > VISIT_MATCH_DAYS else "planned"
        out.append({"due": due.isoformat(), "months": months, "label": label, "items": items, "status": status})
        months = 12 if months == 3 else months + 12
    nxt = next((v for v in out if v["status"] == "planned"), None)
    if nxt:
        nxt["status"] = "next"
    return out


def visit_for(plan: list[dict], when: date) -> dict | None:
    """Položka plánu, ke které patří kontrola v den `when` (±60 dní), jinak None."""
    return next((v for v in plan if abs((date.fromisoformat(v["due"]) - when).days) <= VISIT_MATCH_DAYS), None)


@dataclass
class ArchitectureCheck:
    ok: bool
    warnings: list[str] = field(default_factory=list)


def check_sleep_architecture(
    stage_minutes: dict[str, float],
    tst_min: float | None,
    tolerance_min: float = 5.0,
    trt_min: float | None = None,
    efficiency_pct: float | None = None,
    efficiency_tolerance_pct: float = 3.0,
) -> ArchitectureCheck:
    """Ověří, že součet stadií sedí s TST a efektivita spánku sedí s TST/TRT. Nesoulad jen hlásí (neopravuje)."""
    warnings: list[str] = []
    total = round(sum(stage_minutes.values()), 1)
    if stage_minutes and tst_min is not None and abs(total - tst_min) > tolerance_min:
        warnings.append(
            f"Součet spánkových stadií ({cz.g(total)} min) nesouhlasí s uvedeným TST ({cz.g(tst_min)} min), "
            f"rozdíl {cz.g(round(abs(total - tst_min), 1))} min. Ověřte ve zdrojové zprávě."
        )
    if tst_min is not None and trt_min and trt_min > 0 and efficiency_pct is not None:
        computed_eff = round(100.0 * tst_min / trt_min, 1)
        if abs(computed_eff - efficiency_pct) > efficiency_tolerance_pct:
            warnings.append(
                f"Uvedená efektivita spánku ({cz.g(efficiency_pct)} %) nesouhlasí s poměrem TST/TRT "
                f"({cz.g(computed_eff)} % z {cz.g(tst_min)}/{cz.g(trt_min)} min). Ověřte metodiku výpočtu."
            )
    return ArchitectureCheck(ok=not warnings, warnings=warnings)


def parse_hm(text: str) -> float:
    """'5h 53m' / '5:47' / '05:53:30' / '7,5 min' → minuty."""
    t = text.strip().lower().replace(",", ".").replace("hod.", "h").replace("hod", "h").replace("min.", "m")
    t = t.replace("min", "m").replace(" ", "")
    if not t:
        raise ValueError("Prázdný časový údaj")
    if ":" in t:
        parts = [p.rstrip("hms") for p in t.split(":")]
        hours = float(parts[0] or 0)
        mins = float(parts[1] or 0) if len(parts) > 1 else 0.0
        secs = float(parts[2] or 0) if len(parts) > 2 else 0.0
        res = round(hours * 60 + mins + secs / 60.0, 2)
        return int(res) if res.is_integer() else res
    if "h" not in t:  # jen minuty: '53m', '30 min', '7.5m', '108,4 min'
        res = round(float(t.rstrip("m")), 2)
        return int(res) if res.is_integer() else res
    h, _, rest = t.partition("h")
    m = rest.rstrip("m") or "0"
    res = round(float(h or 0) * 60 + float(m), 2)
    return int(res) if res.is_integer() else res
