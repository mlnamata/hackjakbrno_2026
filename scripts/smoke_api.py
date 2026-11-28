#!/usr/bin/env python3
"""API smoke test nasazeného backendu: 4 scénáře z tests/e2e/README.md bez prohlížeče. Jen stdlib.

    SMOKE_BASE_URL=http://127.0.0.1:8000 SMOKE_TOKEN=<API_TOKEN> python3 scripts/smoke_api.py
    SMOKE_BASE_URL=https://somnoflow.vercel.app SMOKE_COOKIE="somnoflow_staff=…" python3 scripts/smoke_api.py

Zapisuje do FHIR (ESS demo pacienta S900, import Nox S001, zpráva S001): na demo datech je to v pořádku,
všechno je idempotentní nebo s novým ID. Exit 1, když něco nesedí.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get("SMOKE_BASE_URL", "http://127.0.0.1:8000").rstrip("/") + "/api/v1"
HEAD = {"Authorization": f"Bearer {os.environ['SMOKE_TOKEN']}"} if os.environ.get("SMOKE_TOKEN") else {}
if os.environ.get("SMOKE_COOKIE"):
    HEAD["Cookie"] = os.environ["SMOKE_COOKIE"]


def call(method: str, path: str, body: dict | None = None, files: tuple[str, bytes, dict] | None = None) -> dict:
    data, headers = None, dict(HEAD)
    if files:  # multipart: (filename, bytes, form fields)
        b = uuid.uuid4().hex
        name, content, fields = files
        parts = [f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items()]
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\n'
                     f"Content-Type: application/octet-stream\r\n\r\n".encode() + content + b"\r\n")
        data = b"".join(parts) + f"--{b}--\r\n".encode()
        headers["Content-Type"] = f"multipart/form-data; boundary={b}"
    elif body is not None:
        data, headers["Content-Type"] = json.dumps(body).encode(), "application/json"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        raise AssertionError(f"{method} {path} → HTTP {e.code}: {e.read()[:300].decode(errors='replace')}") from e


def s1_health() -> str:
    h = call("GET", "/health")
    assert h["status"] == "ok" and h["fhir"] == "ok", h
    return f"fhir {h['fhir']}, NIS {h['nis_active']}"


def s2_tablet() -> str:
    before = call("GET", "/analytics/time-saved?period=all")["minutes"]
    r = call("POST", "/kiosk/sessions/demo/submit", {"answers": {f"ess-{i}": 1 for i in range(1, 9)},
                                                     "height_cm": 170, "weight_kg": 80, "weight_method": "measured"})
    assert r["ess_total"] == 8 and r["stored"] == "fhir", r
    after = call("GET", "/analytics/time-saved?period=all")["minutes"]
    return f"ESS {r['ess_total']}, BMI {r['bmi']}, uloženo {r['stored']}, ušetřeno {before} → {after} min"


def s3_import_report_nis() -> str:
    pg = (ROOT / "data/vzory/nox_S001_pg.json").read_bytes()
    p = call("POST", "/imports", files=("nox_S001_pg.json", pg, {"kind": "nox"}))
    assert p["patient_id"] == "S001" and p["match"]["method"] == "rc" and p["tables"], p
    c = call("POST", f"/imports/{p['id']}/confirm", {})
    assert c["status"] == "imported", c
    psg = call("POST", "/imports", files=("nox_S001_psg.json", (ROOT / "data/vzory/nox_S001_psg.json").read_bytes(),
                                          {"kind": "nox"}))
    assert any("TST" in w["text"] or "tst" in w["code"] for w in psg["warnings"]), psg["warnings"]
    rep = call("POST", "/reports", {"patient_id": "S001", "template": "pg"})
    call("POST", f"/reports/{rep['id']}/finalize", {"signed_by": "smoke test"})
    out = []
    for nis in ("nis-a", "nis-b"):
        d = call("POST", f"/reports/{rep['id']}/send", {"nis": nis})
        assert d["status"] == "delivered", d
        inbox = call("GET", f"/sim/{nis}/inbox?limit=5")
        assert any(x["patient_id"] == "S001" for x in inbox), nis
        out.append(f"{nis} ✓")
    return f"import {len(c['fhir_ids'])} resources, varování TST ✓, zpráva {rep['id']}, " + ", ".join(out)


def s4_worklist() -> str:
    alerts = call("GET", "/alerts")
    non_use = sorted({a["patient_id"] for a in alerts if a["code"] == "non_use"})
    assert {"S011", "S012"} <= set(non_use), non_use
    found = call("GET", "/search/reports?q=vysok%C3%BD%20%C3%BAnik%20maska&top=2")
    assert {h["patient_id"] for h in found["results"]} == {"S016", "S017"}, found["results"]
    return f"non_use u {len(non_use)} pacientů, Vector Search ({found['engine']}) → S016, S017"


def main() -> int:
    print(f"ClinicFlow API smoke @ {BASE}")
    bad = 0
    for name, fn in [("1 health", s1_health), ("2 tablet ESS", s2_tablet), ("3 import → zpráva → NIS", s3_import_report_nis),
                     ("4 worklist + hledání", s4_worklist)]:
        t = time.perf_counter()
        try:
            msg, ok = fn(), True
        except Exception as e:  # noqa: BLE001 - chceme projít všechny scénáře
            msg, ok = str(e)[:400], False
        bad += not ok
        print(f"{'✓' if ok else '✗'} {name:<26} {time.perf_counter() - t:5.1f} s  {msg}")
    print("OK" if not bad else f"{bad} scénářů selhalo")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
