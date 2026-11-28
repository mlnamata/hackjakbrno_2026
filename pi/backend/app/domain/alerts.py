"""Pravidla varování pro worklist lékaře (docs/05 §4.4, zdroje prahů docs/18 §2). Čistě deterministické.

Vstup je jednoduchý (noci, ESS, data terapie), FHIR tvar řeší app/fhir/alerts.py, sestavení app/services.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta

from app.domain import cz
from app.domain.sleep import ahi_severity, component_entitlements


def cz_date(d: date) -> str:
    """Datum v textu pro člověka: 3. 12. 2026 (v evidence zůstává ISO)."""
    return f"{d.day}. {d.month}. {d.year}"

MIN_HOURS = 4.0
NON_USE_NIGHTS = 3
NON_USE_NIGHTS_NEW = 2       # prvních 30 dní terapie (AASM 2019: telemonitoring v úvodním období)
NEW_THERAPY_DAYS = 30
LOW_ADHERENCE_PCT = 70.0
POOR_ADHERENCE_PCT = 50.0
RESIDUAL_AHI = 10.0
LEAK_P95_RESMED = 24.0       # l/min, „large leak“ ResMed
MISSING_DATA_DAYS = 7
ESS_WORSE = 3
VISIT_SOON_DAYS = 14

SEVERITY_ORDER = {"high": 0, "medium": 1, "low": 2}


@dataclass
class Night:
    day: date
    usage_h: float | None = None
    ahi: float | None = None
    leak_p95: float | None = None


@dataclass
class AlertInput:
    today: date
    device_issued: date | None = None
    nights: dict[date, Night] = field(default_factory=dict)
    adherence_30d_pct: float | None = None
    ess_values: list[int] = field(default_factory=list)  # chronologicky
    next_visit: date | None = None
    last_issued_components: dict[str, date] = field(default_factory=dict)
    ahi_diag: float | None = None  # AHI z diagnostiky (tíže OSA)
    driving: str | None = None  # none | b | professional (řízení vozidla)
    excused: set[date] = field(default_factory=set)  # noci omluvené pro nemoc (docs/28 §F4)
    long_sickness: list[dict] = field(default_factory=list)  # epizody nemoci > 14 nocí bez prodloužení


@dataclass
class Alert:
    code: str
    severity: str
    text: str
    evidence: dict


def is_new_on_pap(issued: date | None, today: date) -> bool:
    return issued is not None and 0 <= (today - issued).days <= NEW_THERAPY_DAYS


def evaluate(i: AlertInput) -> list[Alert]:
    out: list[Alert] = []
    if i.device_issued:
        new = is_new_on_pap(i.device_issued, i.today)
        n = NON_USE_NIGHTS_NEW if new else NON_USE_NIGHTS
        days = [i.today - timedelta(days=k) for k in range(n, 0, -1)]
        if all(d >= i.device_issued for d in days):  # varovat až po n nocích terapie
            usage = [i.nights[d].usage_h if d in i.nights else None for d in days]
            if all((u or 0) < MIN_HOURS for u in usage) and not any(d in i.excused for d in days):
                out.append(Alert("non_use", "high",
                                 f"{n} noci po sobě < 4 h" + (" (prvních 30 dní terapie)" if new else ""),
                                 {"nights": {d.isoformat(): u for d, u in zip(days, usage, strict=True)}}))
        if i.adherence_30d_pct is not None and i.adherence_30d_pct < LOW_ADHERENCE_PCT:
            out.append(Alert("low_adherence", "high" if i.adherence_30d_pct < POOR_ADHERENCE_PCT else "medium",
                             f"Adherence {cz.num(i.adherence_30d_pct)} % nocí ≥ 4 h za 30 dní",
                             {"pct_ge4h": i.adherence_30d_pct}))
        last3 = [i.nights.get(i.today - timedelta(days=k)) for k in (3, 2, 1)]
        if all(x and x.usage_h and (x.ahi or 0) > RESIDUAL_AHI for x in last3):
            out.append(Alert("residual_ahi", "high", "Reziduální AHI > 10/h 3 noci po sobě (k posouzení)",
                             {"ahi": [x.ahi for x in last3]}))
        if all(x and x.usage_h and (x.leak_p95 or 0) > LEAK_P95_RESMED for x in last3):
            out.append(Alert("high_leak", "medium", "Únik P95 > 24 l/min 3 noci po sobě",
                             {"leak_p95_l_min": [x.leak_p95 for x in last3]}))
        last_data = max(i.nights) if i.nights else None
        if (i.today - i.device_issued).days > MISSING_DATA_DAYS and (
                last_data is None or (i.today - last_data).days > MISSING_DATA_DAYS):
            out.append(Alert("missing_data", "medium",
                             f"Bez dat z cloudu od {cz_date(last_data) if last_data else 'výdeje přístroje'}",
                             {"last_data": last_data.isoformat() if last_data else None}))
        ent = component_entitlements(i.device_issued, i.last_issued_components, i.today)
        due = [k for k, v in ent.items() if v["entitled_now"]]
        if due:
            what = ", ".join(cz.ITEM_CS.get(k, k) for k in due)
            out.append(Alert("entitlement_due", "low", f"Nárok na komponenty: {what}", {"components": ent}))
    if len(i.ess_values) >= 2 and i.ess_values[-1] - i.ess_values[-2] >= ESS_WORSE:
        a, b = i.ess_values[-2], i.ess_values[-1]
        out.append(Alert("ess_worse", "medium", f"ESS {a} → {b} (+{b - a} b.)", {"previous": a, "last": b}))
    if i.next_visit and 0 <= (i.next_visit - i.today).days <= VISIT_SOON_DAYS:
        out.append(Alert("visit_due", "low", f"Kontrola {cz_date(i.next_visit)}",
                         {"appointment": i.next_visit.isoformat()}))
    risk = driving_risk(i, out)
    if risk:
        out.append(risk)
    for ep in i.long_sickness:  # úkol pro lékaře: nemoc delší než 14 nocí, další noci se už počítají
        out.append(Alert("long_sickness", "medium",
                         f"Dlouhodobá nemoc: pacient hlásí nemoc od {cz.day(ep['date_from'])} ({ep['nights']} nocí), "
                         "omluva platí jen 14 nocí, posoudit prodloužení", {"sick_episode": ep}))
    return sorted(out, key=lambda a: SEVERITY_ORDER[a.severity])


DRIVING_LABEL = {"b": "řidič skupiny B", "professional": "profesionální řidič"}
ESS_DRIVING = 11  # ESS ≥ 11 = nadměrná denní spavost (docs/05 §4.1)


def driving_risk(i: AlertInput, found: list[Alert]) -> Alert | None:
    """Řidič s těžkou OSA a nedostatečnou léčbou: upozornit lékaře, nikdy automatický závěr o způsobilosti.

    NÁVRH, prahy a postup je třeba ověřit u MVDr. Pavlacké a podle vyhlášky o zdravotní způsobilosti k řízení
    (docs/21, otázka I). Léčba je nedostatečná při `non_use`, adherenci < 70 % nebo ESS ≥ 11.
    """
    if i.driving not in DRIVING_LABEL or ahi_severity(i.ahi_diag) != "severe":
        return None
    reasons = []
    if any(a.code == "non_use" for a in found):
        reasons.append("nepoužívá přístroj")
    if i.adherence_30d_pct is not None and i.adherence_30d_pct < LOW_ADHERENCE_PCT:
        reasons.append(f"adherence {cz.num(i.adherence_30d_pct)} %")
    if i.ess_values and i.ess_values[-1] >= ESS_DRIVING:
        reasons.append(f"ESS {i.ess_values[-1]}")
    if not reasons:
        return None
    sev = "high" if i.driving == "professional" else "medium"
    return Alert("driving_risk", sev,
                 f"{DRIVING_LABEL[i.driving].capitalize()} s těžkou OSA a nedostatečnou léčbou ({', '.join(reasons)}): "
                 "zvážit poučení pacienta a posouzení způsobilosti (návrh, k ověření lékařem)",
                 {"driving": i.driving, "reasons": reasons, "rule": "návrh, ověřit s MVDr. Pavlackou"})
