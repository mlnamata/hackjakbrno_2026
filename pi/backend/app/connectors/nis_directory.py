"""Simulovaný adresář pacientů nemocničního systému (fiktivní osoby, žádná skutečná data).

Slouží simulátorům NIS-A a NIS-B pro příjem pacienta podle RČ. Kontrolní číslice RČ je záměrně neplatná
(`mpi.rc_status` = synthetic), takže se to nikdy nespletlo se skutečným rodným číslem (scripts/check_pii.py).
Dvě osoby odpovídají pacientům S001 a S002 v syntetických datech, třetí je „nový“ pacient pro ukázku založení.
"""

from __future__ import annotations

DIRECTORY: list[dict] = [
    {"rc": "5453014170", "family": "Hrubá", "given": "Alena",
     "birth_date": "1954-03-01", "sex": "female", "insurer": "111"},
    {"rc": "6605012280", "family": "Kratochvíl", "given": "Petr",
     "birth_date": "1966-05-01", "sex": "male", "insurer": "111"},
    {"rc": "7511201000", "family": "Veselý", "given": "Tomáš",
     "birth_date": "1975-11-20", "sex": "male", "insurer": "201"},
]


def lookup(rc: str) -> dict | None:
    return next((p for p in DIRECTORY if p["rc"] == rc), None)


# --- simulovaný rozvrh jiných oddělení (pro kalendář objednávek): deterministický podle RČ, relativně k „dnešku“
DEPARTMENTS = [
    ("Kardiologie", "Echokardiografie", "exam", 9, 30),
    ("Interní ambulance", "Odběr krve a kontrola", "visit", 8, 20),
    ("ORL", "Vyšetření nosu a hrtanu", "exam", 10, 30),
    ("Radiologie", "RTG hrudníku", "exam", 11, 15),
    ("Diabetologie", "Kontrola diabetu", "visit", 13, 30),
    ("Chirurgie", "Plánovaná operace (hospitalizace)", "surgery", 7, 60 * 24 * 3),
    ("Neurologie", "Neurologické vyšetření", "visit", 14, 30),
]


def schedule_for(rc: str, today_iso: str) -> list[dict]:
    """1 až 3 vyšetření na jiných odděleních v rozmezí −30 až +60 dní (fiktivní, stabilní pro stejné RČ)."""
    import hashlib
    from datetime import date, datetime, timedelta

    h = hashlib.sha256(f"somnoflow-sched:{rc}".encode()).digest()
    today = date.fromisoformat(today_iso)
    out = []
    for i in range(1 + h[0] % 3):
        dept, title, cat, hour, minutes = DEPARTMENTS[h[1 + i] % len(DEPARTMENTS)]
        d = today + timedelta(days=(h[4 + i] % 91) - 30)
        while d.weekday() >= 5:
            d += timedelta(days=1)
        start = datetime.combine(d, datetime.min.time()).replace(hour=hour)
        out.append({"start": start.strftime("%Y-%m-%dT%H:%M"),
                    "end": (start + timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M"),
                    "department": dept, "title": title, "category": cat})
    return sorted(out, key=lambda x: x["start"])
