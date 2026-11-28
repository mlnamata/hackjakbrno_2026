"""Objednávání pacientů (kalendář): druhy termínů, zdroje (ambulance, lůžka laboratoře), pracovní doba, kolize.

Čistá logika bez I/O, aby šla testovat. Časy jsou „nástěnné“ (bez časové zóny) ve tvaru YYYY-MM-DDTHH:MM, jak je
zapisují ambulance. Pracovní doba a délky jsou NÁVRH, ověřit se zadavatelkou (docs/21 §Kalendář).
"""

from __future__ import annotations

from datetime import date, datetime, timedelta

FMT = "%Y-%m-%dT%H:%M"
STEP_MIN = 15  # nejmenší krok začátku termínu
AMBULANCE_OPEN, AMBULANCE_CLOSE = (7, 0), (16, 0)  # po až pá
# Hospitalizace (diagnostika PSG, titrace): nástup vždy ve 13:00, pacient je na jednom z 5 pokojů do rána
# (MVDr. Pavlacká, 28. 11.). Délka 18 h = do 7:00 dalšího dne.
LAB_START_FROM, LAB_START_TO = (13, 0), (13, 0)
LAB_MINUTES = 18 * 60

AMBULANCES = ["Ambulance 1", "Ambulance 2"]
BEDS = [f"Pokoj {n}" for n in range(1, 6)]  # 5 pokojů laboratoře, na každém jeden pacient (#51)
LEGACY_BED = "Postel "  # starší termíny ukládaly lůžko jako „Postel N“, čte se jako „Pokoj N“


def room(resource: str | None) -> str | None:
    return f"Pokoj {resource[len(LEGACY_BED):]}" if resource and resource.startswith(LEGACY_BED) else resource

# kód → (název, výchozí délka v minutách, skupina zdrojů)
KINDS: dict[str, tuple[str, int, str]] = {
    "kontrola-pap": ("Kontrola PAP", 30, "ambulance"),
    "prvni-vysetreni": ("První vyšetření", 45, "ambulance"),
    "predani-pg": ("Polygrafie: nasazení přístroje", 30, "ambulance"),
    "komponenty": ("Výdej a výběr komponent", 20, "ambulance"),
    "psg": ("Polysomnografie (hospitalizace)", LAB_MINUTES, "lab"),
    "titrace": ("Titrace PAP (hospitalizace)", LAB_MINUTES, "lab"),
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


def validate(kind: str, resource: str, start: datetime, end: datetime, today: date,
             closed: set[date] | frozenset[date] = frozenset()) -> str | None:
    """Vrací kód chyby, nebo None, když je termín přípustný. `closed` = dny, kdy má ambulance zavřeno."""
    if kind not in KINDS:
        return "unknown_kind"
    if start.date() in closed:
        return "closed_day"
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


def free_slots(existing: list[dict], kind: str, resource: str, day: date, minutes: int, today: date,
               closed: set[date] | frozenset[date] = frozenset()) -> list[str]:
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
        if validate(kind, resource, t, end, today, closed) is None and not conflicts(existing, "", resource, t, end):
            out.append(fmt(t))
        t += timedelta(minutes=STEP_MIN)
    return out


# --- souvislosti pro lékaře při objednání: co dalšího pacient má (jen upozornění, objednávku neblokuje)
NEAR_DAYS = 3  # „blízko“ = ±3 dny
HOSPITAL_DAYS = 7  # hospitalizace / operace ±7 dní
DUPLICATE_DAYS = 60  # stejný druh termínu už objednaný v příštích 60 dnech


def context_hints(start: datetime, kind: str, items: list[dict], sick: list[dict]) -> list[dict]:
    """Upozornění pro lékaře k zvolenému času. `items`: ostatní termíny a vyšetření pacienta
    `{start, end, title, department, category, kind?, source}` (bez právě upravovaného), `sick`: epizody nemoci
    `{date_from, date_to}`. Vrací `[{severity: warn|info, code, text}]`, nejzávažnější první."""
    out: list[dict] = []
    day = start.date()
    for it in items:
        s, e = parse(it["start"]), parse(it["end"])
        label = f"{it['title']} ({it['department']}) {s.day}. {s.month}. v {s:%H:%M}"
        if it.get("category") in ("hospitalization", "surgery") and \
                (s.date() - timedelta(days=HOSPITAL_DAYS)) <= day <= (e.date() + timedelta(days=HOSPITAL_DAYS)):
            text = f"Kolem tohoto data má plánovanou hospitalizaci nebo operaci: {label}. Zvažte jiný termín."
            out.append({"severity": "warn", "code": "hospital_near", "text": text})
            continue
        if s.date() == day or e.date() == day:
            out.append({"severity": "warn", "code": "same_day", "text": f"Ten den má i: {label}."})
            continue
        if it.get("kind") in ("psg", "titrace") and (s.date() == day - timedelta(days=1) or s.date() == day):
            out.append({"severity": "warn", "code": "after_lab_night",
                        "text": f"Noc předtím je ve spánkové laboratoři: {label}."})
            continue
        if it.get("kind") == kind and kind != "jine" and timedelta(0) < (s - start) <= timedelta(days=DUPLICATE_DAYS):
            out.append({"severity": "warn", "code": "duplicate",
                        "text": f"Stejný druh termínu už má objednaný: {label}."})
            continue
        if abs((s.date() - day).days) <= NEAR_DAYS:
            out.append({"severity": "info", "code": "near", "text": f"Blízko termínu: {label}."})
    for ep in sick:
        lo = date.fromisoformat(ep["date_from"])
        hi = date.fromisoformat(ep["date_to"]) if ep.get("date_to") else None
        if lo <= day and (hi is None or day <= hi + timedelta(days=NEAR_DAYS)):
            until = f" do {hi.day}. {hi.month}." if hi else "."
            out.append({"severity": "info", "code": "patient_sick",
                        "text": f"Pacient v aplikaci hlásí nemoc od {lo.day}. {lo.month}.{until}"})
    return sorted(out, key=lambda h: 0 if h["severity"] == "warn" else 1)
