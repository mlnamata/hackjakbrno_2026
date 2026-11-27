#!/usr/bin/env python3
"""Nahraje data/synthetic/bundles/*.json do FHIR serveru (idempotentní PUT transaction). Jen stdlib.

    FHIR_BASE_URL=http://127.0.0.1:52773/fhir/r4 FHIR_USER=SuperUser FHIR_PASSWORD=… python3 scripts/seed_fhir.py
    FHIR_BASE_URL=http://127.0.0.1:8080/fhir python3 scripts/seed_fhir.py            # HAPI bez autentizace
Volby: --only S001,S002  --chunk 150
Q: shared/fhir/Questionnaire-ess-cz.json se nahraje vždy jako první.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def request(method: str, url: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
                                 headers={"Content-Type": "application/fhir+json", "Accept": "application/fhir+json"})
    user, pwd = os.environ.get("FHIR_USER", ""), os.environ.get("FHIR_PASSWORD", "")
    if user:
        req.add_header("Authorization", "Basic " + base64.b64encode(f"{user}:{pwd}".encode()).decode())
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raise SystemExit(f"HTTP {e.code} {method} {url}: {e.read()[:800].decode(errors='replace')}") from e


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--chunk", type=int, default=150)
    args = ap.parse_args()
    base = os.environ.get("FHIR_BASE_URL", "http://127.0.0.1:52773/fhir/r4").rstrip("/")
    meta = request("GET", f"{base}/metadata")
    print(f"FHIR {meta.get('fhirVersion')} @ {base}")
    q = ROOT / "shared/fhir/Questionnaire-ess-cz.json"
    if q.exists():
        res = json.loads(q.read_text(encoding="utf-8"))
        request("PUT", f"{base}/Questionnaire/{res['id']}", res)
        print("Questionnaire/ess-cz ✓")
    files = sorted((ROOT / "data/synthetic/bundles").glob("*.json"))
    if not files:
        raise SystemExit("Žádné bundly. Nejdřív: python3 scripts/generate_synthetic.py")
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    total = 0
    for f in files:
        if only and f.stem not in only:
            continue
        entries = json.loads(f.read_text(encoding="utf-8"))["entry"]
        # pořadí podle referencí: odkazovaný resource musí existovat dřív, než na něj odkáže jiná dávka
        order = {"Patient": 0, "Device": 1, "QuestionnaireResponse": 2, "Observation": 3, "Condition": 4,
                 "DiagnosticReport": 5, "DeviceUseStatement": 6}
        entries.sort(key=lambda e: order.get(e["resource"]["resourceType"], 9))
        for i in range(0, len(entries), args.chunk):
            request("POST", base, {"resourceType": "Bundle", "type": "transaction", "entry": entries[i:i + args.chunk]})
        total += len(entries)
        print(f"{f.stem}: {len(entries)} resources ✓")
    print(f"Hotovo: {total} resources.")
    for rtype in ("Patient", "Observation", "DiagnosticReport", "Device"):
        cnt = request("GET", f"{base}/{rtype}?_summary=count").get("total")
        print(f"  {rtype}: {cnt}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
