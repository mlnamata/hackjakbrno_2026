"""Průběžné dotazníky mezi kontrolami (docs/29): plán kol a deterministické vyhodnocení průběhu za rok.

Pacient na PAP dostane každých `interval` dní (výchozí 90, tj. 4× ročně) SMS s odkazem na dotazník spavosti (ESS)
v aplikaci. Lékař u kontroly vidí všechna kola za posledních 12 měsíců: skóre ESS, adherenci k PAP a reziduální AHI
za 30 nocí před vyplněním, nevyplněná kola a nálezy.

Nálezy jsou pozorování nad daty s prahy ze zdroje, ne diagnóza ani doporučení léčby:
- ESS ≥ 11 = nadměrná denní spavost (Johns 1991, docs/05 §4.1, app/domain/ess.py),
- změna ESS o ≥ 3 body proti prvnímu kolu v roce (MCID ESS je asi 2–3 body, Patel et al. 2018, AJRCCM;
  práh 3 je NÁVRH, ověřit u MVDr. Pavlacké),
- adherence < 70 % nocí ≥ 4 h (docs/05 §4.4),
- dvě a více nevyplněných kol po sobě.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

ESS_EDS = 11            # od tohoto skóre nadměrná denní spavost (docs/05 §4.1)
ESS_CHANGE = 3          # klinicky významná změna, návrh (viz výše)
ADHERENCE_GOOD = 70.0   # % nocí ≥ 4 h (docs/05 §4.4)
EARLY_DAYS = 14         # ESS vyplněné do 14 dní před termínem kola se počítá do kola
SKIP_BEFORE_VISIT = 21  # blízko kontroly se kolo neposílá: dotazník před kontrolou (#52) to pokryje
YEAR = 365


@dataclass(frozen=True)
class Round:
    due: date
    ess: int | None = None
    ess_date: date | None = None
    sent: bool = False


def round_dates(anchor: date | None, today: date, interval: int) -> list[date]:
    """Termíny kol od začátku terapie po dnešek, jen posledních 12 měsíců."""
    if not anchor or interval <= 0:
        return []
    out, d = [], anchor + timedelta(days=interval)
    while d <= today:
        if (today - d).days < YEAR:
            out.append(d)
        d += timedelta(days=interval)
    return out


def assign(dates: list[date], ess: list[tuple[date, int]], interval: int, sent: set[str]) -> list[Round]:
    """Ke každému kolu nejbližší ESS v okně [termín − 14 dní, další termín)."""
    out = []
    for d in dates:
        end = d + timedelta(days=interval)
        hit = [(x, s) for x, s in ess if d - timedelta(days=EARLY_DAYS) <= x < end]
        x, s = hit[0] if hit else (None, None)
        out.append(Round(due=d, ess=s, ess_date=x, sent=d.isoformat() in sent))
    return out


def due_now(rounds: list[Round], today: date, next_visit: date | None) -> Round | None:
    """Aktuální kolo, kterému je potřeba poslat SMS: nevyplněné, ještě neposlané, kontrola není blízko."""
    if not rounds:
        return None
    r = rounds[-1]
    if r.ess is not None or r.sent:
        return None
    if next_visit and 0 <= (next_visit - today).days <= SKIP_BEFORE_VISIT:
        return None
    return r


def findings(rounds: list[Round], adherence_pct: dict[str, float | None]) -> list[dict]:
    """Nálezy za rok: {code, severity, text}. `adherence_pct` = % nocí ≥ 4 h za 30 nocí před kolem (klíč ISO termín)."""
    out: list[dict] = []
    answered = [r for r in rounds if r.ess is not None]
    if answered:
        first, last = answered[0], answered[-1]
        if last.ess >= ESS_EDS:
            out.append({"code": "ess_eds", "severity": "high" if last.ess >= 16 else "medium",
                        "text": f"Poslední ESS {last.ess} b. (≥ {ESS_EDS} = nadměrná denní spavost)."})
        if len(answered) > 1:
            delta = last.ess - first.ess
            if delta >= ESS_CHANGE:
                out.append({"code": "ess_worse", "severity": "medium",
                            "text": f"ESS se za rok zhoršilo o {delta} b. ({first.ess} → {last.ess})."})
            elif delta <= -ESS_CHANGE:
                out.append({"code": "ess_better", "severity": "info",
                            "text": f"ESS se za rok zlepšilo o {-delta} b. ({first.ess} → {last.ess})."})
        adh = adherence_pct.get(last.due.isoformat())
        if last.ess >= ESS_EDS and adh is not None and adh >= ADHERENCE_GOOD:
            out.append({"code": "eds_despite_adherence", "severity": "medium",
                        "text": f"Spavost přetrvává i při dobré adherenci ({adh:.0f} % nocí ≥ 4 h)."})
    low = [r for r in rounds if (a := adherence_pct.get(r.due.isoformat())) is not None and a < ADHERENCE_GOOD]
    if low:
        out.append({"code": "low_adherence", "severity": "medium",
                    "text": f"Adherence pod {ADHERENCE_GOOD:.0f} % v {len(low)} z {len(rounds)} kol "
                            f"(posledních 30 nocí před kolem)."})
    streak = 0
    for r in rounds[:-1]:  # poslední kolo je ještě otevřené (okno do dalšího termínu)
        streak = streak + 1 if r.ess is None else 0
    if streak >= 2:
        out.append({"code": "unanswered", "severity": "low",
                    "text": f"Pacient nevyplnil {streak} kola dotazníku po sobě."})
    return out
