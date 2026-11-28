"""Epworthská škála spavosti (ESS) – zdroj pravdy pro výpočet skóre.

Položky přesně podle formuláře FN Brno (4-1051/26/1). Odpovědi 0–3, součet 0–24.
Neúplný dotazník nemá skóre (nikdy nedopočítáváme chybějící odpověď).
Interpretace (Johns 1991, běžně užívané pásmo): 0–5 nižší normální, 6–10 vyšší normální,
11–12 lehká, 13–15 střední, 16–24 těžká nadměrná denní spavost. Viz docs/05_FHIR_MODEL.md §4.1.
"""

from __future__ import annotations

from dataclasses import dataclass

ESS_ITEMS: list[tuple[str, str]] = [
    ("ess-1", "Četba vsedě"),
    ("ess-2", "Sledování televize"),
    ("ess-3", "Nečinné sezení na veřejném místě"),
    ("ess-4", "Při hodinové jízdě jako spolujezdec"),
    ("ess-5", "Při odpoledním ležení, když to okolnosti dovolují"),
    ("ess-6", "Při hovoru vsedě"),
    ("ess-7", "Vsedě, v klidu, po jídle bez alkoholu"),
    ("ess-8", "V automobilu stojícím několik minut v dopravní zácpě"),
]
ESS_LINK_IDS = [link_id for link_id, _ in ESS_ITEMS]


@dataclass(frozen=True)
class EssResult:
    total: int
    code: str
    label: str


def _interpret(total: int) -> tuple[str, str]:
    if total <= 5:
        return "normal-low", "Nižší normální denní spavost"
    if total <= 10:
        return "normal-high", "Vyšší normální denní spavost"
    if total <= 12:
        return "eds-mild", "Lehká nadměrná denní spavost"
    if total <= 15:
        return "eds-moderate", "Střední nadměrná denní spavost"
    return "eds-severe", "Těžká nadměrná denní spavost"


def score(answers: dict[str, int]) -> EssResult:
    """Spočítá ESS. Vyhodí ValueError, když odpověď chybí nebo je mimo 0–3."""
    missing = [lid for lid in ESS_LINK_IDS if lid not in answers or answers[lid] is None]
    if missing:
        raise ValueError(f"Chybí odpovědi: {', '.join(missing)}")
    for lid in ESS_LINK_IDS:
        v = answers[lid]
        if not isinstance(v, int) or isinstance(v, bool) or not 0 <= v <= 3:
            raise ValueError(f"Neplatná odpověď {lid}={v!r} (povoleno 0–3)")
    total = sum(answers[lid] for lid in ESS_LINK_IDS)
    code, label = _interpret(total)
    return EssResult(total=total, code=code, label=label)


def bmi(height_cm: float | None, weight_kg: float | None) -> float | None:
    if not height_cm or not weight_kg:
        return None
    if not (50 <= height_cm <= 250 and 20 <= weight_kg <= 350):
        return None
    return round(weight_kg / (height_cm / 100) ** 2, 1)


def waist_hip_ratio(waist_cm: float | None, hip_cm: float | None) -> float | None:
    """Poměr pas/boky (WHR), 2 desetinná místa. Bez obou hodnot není (nedopočítáváme)."""
    if not waist_cm or not hip_cm:
        return None
    return round(waist_cm / hip_cm, 2)


def waist_height_ratio(waist_cm: float | None, height_cm: float | None) -> float | None:
    """Poměr pas/výška (WHtR), 2 desetinná místa."""
    if not waist_cm or not height_cm:
        return None
    return round(waist_cm / height_cm, 2)
