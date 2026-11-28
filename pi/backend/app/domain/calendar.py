"""Objednávání pacientů (kalendář): druhy termínů, zdroje (ambulance, lůžka laboratoře), pracovní doba, kolize.

Čistá logika bez I/O, aby šla testovat. Časy jsou „nástěnné“ (bez časové zóny) ve tvaru YYYY-MM-DDTHH:MM, jak je
zapisují ambulance. Pracovní doba a délky jsou NÁVRH, ověřit se zadavatelkou (docs/21 §Kalendář).
"""

from __future__ import annotations

from datetime import date, datetime, timedelta

FMT = "%Y-%m-%dT%H:%M"
STEP_MIN = 15  # nejmenší krok začátku termínu
AMBULANCE_OPEN, AMBULANCE_CLOSE = (7, 0), (16, 0)  # po až pá
LAB_START_FROM, LAB_START_TO = (19, 0), (23, 0)  # nástup do spánkové laboratoře

AMBULANCES = ["Ambulance 1", "Ambulance 2"]
BEDS = [f"Postel {n}" for n in range(1, 6)]  # lůžka 1 až 5 jako na papírovém protokolu technika (#51)

# kód → (název, výchozí délka v minutách, skupina zdrojů)
KINDS: dict[str, tuple[str, int, str]] = {
    "kontrola-pap": ("Kontrola PAP", 30, "ambulance"),
    "prvni-vysetreni": ("První vyšetření", 45, "ambulance"),
    "predani-pg": ("Polygrafie: nasazení přístroje", 30, "ambulance"),
    "komponenty": ("Výdej a výběr komponent", 20, "ambulance"),
    "psg": ("Polysomnografie (noc)", 600, "lab"),
    "titrace": ("Titrace PAP (noc)", 600, "lab"),
    "jine": ("Jiné", 30, "ambulance"),
}


def parse(value: str) -> datetime:
    return datetime.strptime(value[:16], FMT)


def fmt(dt: datetime) -> str:
    return dt.strftime(FMT)


def resources_for(kind: str) -> list[str]:
    return BEDS if KINDS[kind][2] == "lab" else AMBULANCES


def overlaps(a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime) -> bool:
    return a_start < b_end and b_start < a_end


def validate(kind: str, resource: str, start: datetime, end: datetime, today: date) -> str | None:
    """Vrací kód chyby, nebo None, když je termín přípustný."""
    if kind not in KINDS:
        return "unknown_kind"
    if resource not in resources_for(kind):
        return "resource_not_for_kind"
    if end <= start:
        return "bad_duration"
    if start.date() < today:
        return "in_the_past"
    if start.minute % STEP_MIN:
        return "bad_step"
    if KINDS[kind][2] == "lab":
        lo = start.replace(hour=LAB_START_FROM[0], minute=LAB_START_FROM[1])
        hi = start.replace(hour=LAB_START_TO[0], minute=LAB_START_TO[1])
        return None if lo <= start <= hi else "outside_lab_hours"
    if start.weekday() >= 5:
        return "weekend"
    opens = start.replace(hour=AMBULANCE_OPEN[0], minute=AMBULANCE_OPEN[1])
    closes = start.replace(hour=AMBULANCE_CLOSE[0], minute=AMBULANCE_CLOSE[1])
    return None if opens <= start and end <= closes else "outside_hours"


def conflicts(existing: list[dict], patient_id: str, resource: str, start: datetime, end: datetime,
              ignore_id: str | None = None) -> list[dict]:
    """Kolize s uloženými termíny: stejný zdroj (ambulance, lůžko) nebo tentýž pacient ve stejnou dobu."""
    out = []
    for a in existing:
        if a["id"] == ignore_id or a["status"] == "cancelled":
            continue
        if not overlaps(start, end, parse(a["start"]), parse(a["end"])):
            continue
        if a.get("resource") == resource:
            out.append({**a, "reason": "resource_busy"})
        elif a["patient_id"] == patient_id:
            out.append({**a, "reason": "patient_busy"})
    return out


def free_slots(existing: list[dict], kind: str, resource: str, day: date, minutes: int, today: date) -> list[str]:
    """Volné začátky termínu v daný den (po krocích STEP_MIN) pro jeden zdroj."""
    if KINDS[kind][2] == "lab":
        first = datetime.combine(day, datetime.min.time()).replace(hour=LAB_START_FROM[0], minute=LAB_START_FROM[1])
        last = first.replace(hour=LAB_START_TO[0], minute=LAB_START_TO[1])
    else:
        first = datetime.combine(day, datetime.min.time()).replace(hour=AMBULANCE_OPEN[0], minute=AMBULANCE_OPEN[1])
        last = first.replace(hour=AMBULANCE_CLOSE[0], minute=AMBULANCE_CLOSE[1]) - timedelta(minutes=minutes)
    out, t = [], first
    while t <= last:
        end = t + timedelta(minutes=minutes)
        if validate(kind, resource, t, end, today) is None and not conflicts(existing, "", resource, t, end):
            out.append(fmt(t))
        t += timedelta(minutes=STEP_MIN)
    return out
