#!/usr/bin/env python3
"""Ověří seed na FHIR serveru (IRIS / HAPI): počty a dotazy, které používá backend. Jen stdlib.

    FHIR_BASE_URL=http://127.0.0.1:52773/fhir/r4 FHIR_USER=SuperUser FHIR_PASSWORD=… python3 scripts/verify_fhir.py

Každý řádek = jeden dotaz (cesta je zároveň ukázka pro C2), očekávání a výsledek. Exit 1, když něco nesedí.
"""

from __future__ import annotations

import base64
import json
import os
import sys
import time
import urllib.parse
import urllib.request

BASE = os.environ.get("FHIR_BASE_URL", "http://127.0.0.1:52773/fhir/r4").rstrip("/")
SM = "https://somnoflow.example.org/fhir/CodeSystem/sleep-metric"
RC = "https://ncez.mzcr.cz/fhir/sid/rcis"
TAG = "https://somnoflow.example.org/fhir/tag|synthetic"


def get(path: str) -> dict:
    req = urllib.request.Request(f"{BASE}/{path}", headers={"Accept": "application/fhir+json"})
    if os.environ.get("FHIR_USER"):
        tok = base64.b64encode(f"{os.environ['FHIR_USER']}:{os.environ.get('FHIR_PASSWORD', '')}".encode()).decode()
        req.add_header("Authorization", f"Basic {tok}")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def q(v: str) -> str:
    return urllib.parse.quote(v, safe="")


CHECKS = [  # (popis, cesta, funkce → hodnota, očekávání)
    ("pacienti (≥ 62, demo přidá S900)", "Patient?_summary=count", lambda b: b["total"] >= 62, True),
    ("syntetický tag", f"Patient?_tag={q(TAG)}&_summary=count", lambda b: b["total"], 62),
    ("MPI: pacient podle RČ", f"Patient?identifier={q(RC + '|5453014170')}", lambda b: b["entry"][0]["resource"]["id"],
     "S001"),
    ("noci PAP S002", f"Observation?subject=Patient/S002&code={q(SM + '|pap-night')}&_summary=count",
     lambda b: b["total"], 376),
    ("noci S011 od 20. 11.", f"Observation?subject=Patient/S011&code={q(SM + '|pap-night')}&date=ge2026-11-20"
     "&_sort=date&_count=50", lambda b: len(b.get("entry", [])), 7),
    ("ESS S001", f"Observation?subject=Patient/S001&code={q(SM + '|ess-total')}",
     lambda b: b["entry"][0]["resource"]["valueInteger"], 8),
    ("ODI přes LOINC (2. coding)", f"Observation?code={q('http://loinc.org|90567-9')}&_summary=count",
     lambda b: b["total"] > 60, True),
    ("PG S001 + výsledky (_include, ≥ 10)",
     "DiagnosticReport?subject=Patient/S001&code=pg&_include=DiagnosticReport:result",
     lambda b: len(b.get("entry", [])) >= 10, True),  # import Nox přidá řádky tabulek
    ("kontroly do 14 dní (visit_due)", "Appointment?date=ge2026-11-27&date=le2026-12-11&_summary=count",
     lambda b: b["total"], 2),
    ("notifikace S011", "Communication?subject=Patient/S011", lambda b: len(b.get("entry", [])), 1),
    ("návštěvy S001", "Encounter?subject=Patient/S001&_sort=date", lambda b: len(b.get("entry", [])), 2),
    ("pacienti s PAP", "DeviceUseStatement?_summary=count", lambda b: b["total"], 54),
    ("dg G47.3", f"Condition?code={q('http://hl7.org/fhir/sid/icd-10|G47.3')}&_summary=count",
     lambda b: b["total"], 62),
    ("Questionnaire ESS", f"Questionnaire?url={q('https://somnoflow.example.org/fhir/Questionnaire/ess-cz')}",
     lambda b: b["entry"][0]["resource"]["id"], "ess-cz"),
]


def main() -> int:
    print(f"FHIR @ {BASE}")
    bad = 0
    for name, path, fn, want in CHECKS:
        t = time.perf_counter()
        try:
            got = fn(get(path))
        except Exception as e:  # noqa: BLE001 - chceme vypsat všechny dotazy, ne spadnout na prvním
            got = f"chyba: {e}"
        ok = got == want
        bad += not ok
        print(f"{'✓' if ok else '✗'} {name:<32} {got!s:<10} (čekáno {want}) {1000 * (time.perf_counter() - t):5.0f} ms  {path}")
    print("OK" if not bad else f"{bad} kontrol nesedí")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
