"""Deterministická klinická logika spánkové medicíny. Prahy a zdroje: docs/05_FHIR_MODEL.md §4.

Nic z toho nepočítá LLM. Každá funkce má test v tests/test_sleep.py.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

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
    category: str  # good | risk | poor
    compliant: bool


# Výchozí prahy (konfigurovatelné): ≥ 4 h/noc v ≥ 70 % nocí = adherence (běžná definice, CMS).
MIN_HOURS = 4.0
GOOD_PCT = 70.0
RISK_PCT = 50.0


def adherence(usage_hours: list[float | None]) -> Adherence:
    """usage_hours: hodiny užití za každou noc v okně (None/0 = nepoužito)."""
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


def vzp_signal_code(attends_controls: bool, good_cooperation: bool) -> tuple[str, str]:
    """Signální kódy VZP (odbornost 999) z přílohy FN Brno k žádosti o CPAP/BiPAP."""
    if not attends_controls:
        return "99977", "Pacient nechodí na kontroly"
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


@dataclass
class ArchitectureCheck:
    ok: bool
    warnings: list[str] = field(default_factory=list)


def check_sleep_architecture(stage_minutes: dict[str, float], tst_min: float | None,
                             tolerance_min: float = 5.0) -> ArchitectureCheck:
    """Ověří, že součet stadií sedí s TST. Nesoulad jen hlásí (neopravuje)."""
    warnings: list[str] = []
    total = round(sum(stage_minutes.values()), 1)
    if tst_min is not None and abs(total - tst_min) > tolerance_min:
        warnings.append(
            f"Součet spánkových stadií ({total} min) nesouhlasí s uvedeným TST ({tst_min} min), "
            f"rozdíl {round(abs(total - tst_min), 1)} min. Ověřte ve zdrojové zprávě."
        )
    return ArchitectureCheck(ok=not warnings, warnings=warnings)


def parse_hm(text: str) -> float:
    """'5h 53m' / '5:47' / '5 h 47 min' → minuty."""
    t = text.lower().replace("min", "m").replace(" ", "")
    if ":" in t:
        h, m = t.split(":")[:2]
        return int(h) * 60 + int(m.rstrip("hm") or 0)
    if "h" not in t:  # jen minuty: '53m', '30 min'
        return int(t.rstrip("m"))
    h, _, rest = t.partition("h")
    m = rest.rstrip("m") or "0"
    return int(h or 0) * 60 + int(m)
