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
