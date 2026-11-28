"""Demo data kalendáře: zaplní ambulance a noční laboratoř tak, jak to bude vypadat v běžném provozu (docs/26 §6).

Deterministické (stejný seed = stejný kalendář), bez náhodných hodnot z času. Vychází z „dneška“ aplikace:
tento a příští týden. Ambulance 1 pracuje každý pracovní den, Ambulance 2 v úterý a ve čtvrtek (druhá ordinace).
Noční laboratoř (lůžka 1 až 5) je obsazená 1 až 4 lůžky, o víkendu méně. Poledne ambulance nepřijímá.
Termíny jdou do FHIR (Appointment) po dávkách po 50, ať start nezatíží server stovkami samostatných zápisů.
"""

from __future__ import annotations

import random
from datetime import date, datetime, time, timedelta

from app import store
from app.domain import calendar as cal
from app.services import datastore

WEEKS = 2
KINDS_AMB = [("kontrola-pap", 52), ("prvni-vysetreni", 14), ("predani-pg", 12), ("komponenty", 14), ("jine", 8)]
NOTES = {
    "kontrola-pap": [None, None, "ročni kontrola", "kontrola těsnosti masky", "po 2 měsících terapie"],
    "prvni-vysetreni": ["první návštěva, přinést zprávu praktického lékaře", "doporučení od praktika"],
    "predani-pg": ["nasazení domácí polygrafie, poučení"],
    "komponenty": ["výběr masky", "výměna filtrů a hadice", None],
    "jine": ["konzultace výsledků", "telefonická domluva"],
}
NIGHT_NOTE = {"psg": "diagnostická noc", "titrace": "titrace tlaku"}


def _monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _pick(rng: random.Random, weighted: list[tuple[str, int]]) -> str:
    total = sum(w for _, w in weighted)
    x = rng.uniform(0, total)
    for item, w in weighted:
        x -= w
        if x <= 0:
            return item
    return weighted[0][0]


def build(patients: list[str], today: date, taken_ids: set[str], seed: str = "somnoflow-calendar") -> list[dict]:
    """Seznam termínů (bez zápisu). `patients` = pseudonymy v pořadí, `taken_ids` = ID už existujících termínů."""
    rng = random.Random(seed)
    order = patients[:]
    rng.shuffle(order)
    cursor = 0
    last_day: dict[str, date] = {}
    out: list[dict] = []
    used = set(taken_ids)

    def next_patient(day: date) -> str | None:
        nonlocal cursor
        for _ in range(len(order)):
            pid = order[cursor % len(order)]
            cursor += 1
            if pid not in last_day or abs((day - last_day[pid]).days) >= 7:
                last_day[pid] = day
                return pid
        return None  # nikdo bez termínu v okolí 7 dní, raději volný čas než opakovaný pacient

    def add(pid: str | None, kind: str, resource: str, start: datetime, minutes: int, note: str | None) -> None:
        if pid is None:
            return
        end = start + timedelta(minutes=minutes)
        a = {"id": f"{pid}-appt-{start:%Y%m%d}", "patient_id": pid, "start": cal.fmt(start), "end": cal.fmt(end),
             "minutes": minutes, "kind": kind, "resource": resource, "note": note or cal.KINDS[kind][0],
             "status": "booked", "created_by": "demo"}
        n = 1
        while a["id"] in used:
            n += 1
            a["id"] = f"{pid}-appt-{start:%Y%m%d}-{n:02d}"
        if cal.conflicts(out, pid, resource, start, end):
            return
        used.add(a["id"])
        out.append(a)

    first = _monday(today)
    for offset in range(WEEKS * 7):
        day = first + timedelta(days=offset)
        weekday = day.weekday()
        # --- ambulance: Ambulance 1 každý pracovní den, Ambulance 2 v úterý a ve čtvrtek
        if weekday < 5:
            for resource, active in (("Ambulance 1", True), ("Ambulance 2", weekday in (1, 3))):
                if not active:
                    continue
                # příští týden je zaplněný méně; v praxi cca 7 pacientů na ambulanci a den
                busy = 0.5 if offset < 7 else 0.38
                t = datetime.combine(day, time(7, 30))
                while t < datetime.combine(day, time(15, 30)):
                    if time(11, 30) <= t.time() < time(12, 15):  # oběd
                        t = datetime.combine(day, time(12, 15))
                        continue
                    if rng.random() < busy:
                        kind = _pick(rng, KINDS_AMB)
                        minutes = cal.KINDS[kind][1]
                        if t + timedelta(minutes=minutes) > datetime.combine(day, time(15, 45)):
                            break
                        add(next_patient(day), kind, resource, t, minutes, rng.choice(NOTES[kind]))
                        t += timedelta(minutes=minutes + rng.choice([0, 0, 15]))
                    else:
                        t += timedelta(minutes=15 * rng.choice([1, 2]))
        # --- noční laboratoř: lůžka 1 až 5, o víkendu méně
        beds = rng.randint(2, 4) if weekday < 4 else rng.randint(0, 2) if weekday == 4 else rng.randint(0, 1)
        for bed in rng.sample(cal.BEDS, beds):
            kind = "psg" if rng.random() < 0.55 else "titrace"
            rng.choice([20, 20, 21]), rng.choice([0, 30, 0])  # ponytail: drží stejnou náhodnou řadu jako dřív
            start = datetime.combine(day, time(*cal.LAB_START_FROM))  # hospitalizace: nástup ve 13:00
            add(next_patient(day), kind, bed, start, cal.KINDS[kind][1], NIGHT_NOTE[kind])
    return sorted(out, key=lambda a: (a["start"], a["resource"]))


def seed(force: bool = False) -> int:
    """Naplní kalendář demo daty. Bez `force` jen když v něm nejsou žádné lokální termíny. Vrací počet termínů."""
    if not force and store.list_appointments():
        return 0
    data = datastore.snapshot()
    if not data:
        return 0
    taken = {a["id"] for res in data.values() for a in res.get("Appointment", [])}
    rows = build(sorted(data), datastore.demo_today(data), taken)
    store.save_appointments(rows)  # po dávkách po 50
    return len(rows)
