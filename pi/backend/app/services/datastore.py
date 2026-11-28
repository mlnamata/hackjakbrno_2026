"""Snímek klinických dat seskupený po pacientech. Zdroj: FHIR server (výchozí) nebo bundly (offline / testy).

Pro ~60 pacientů a ~7 tis. resources: paralelní $everything po pacientech a krátký TTL v paměti
(IRIS lokálně < 1 s). Po zápisu do FHIR volej invalidate().
"""

from __future__ import annotations

import json
import logging
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import httpx
from fastapi import HTTPException

from app.config import get_settings
from app.fhir.client import FhirClient, FhirError

log = logging.getLogger("somnoflow.datastore")

TYPES = ["Patient", "Observation", "DiagnosticReport", "Condition", "Device", "DeviceUseStatement",
         "QuestionnaireResponse", "Encounter", "Appointment", "MedicationStatement", "Communication",
         "DocumentReference", "Composition", "Flag", "DetectedIssue", "Provenance", "Procedure"]

Grouped = dict[str, dict[str, list[dict]]]

_lock = threading.Lock()
_cache: dict = {"at": 0.0, "data": None}


def _patient_of(r: dict) -> str | None:
    if r["resourceType"] == "Patient":
        return r["id"]
    for key in ("subject", "patient"):
        ref = (r.get(key) or {}).get("reference", "")
        if ref.startswith("Patient/"):
            return ref.split("/", 1)[1]
    for p in r.get("participant", []):  # Appointment
        ref = (p.get("actor") or {}).get("reference", "")
        if ref.startswith("Patient/"):
            return ref.split("/", 1)[1]
    return None


def group(resources: list[dict]) -> Grouped:
    out: Grouped = defaultdict(lambda: defaultdict(list))
    for r in resources:
        pid = _patient_of(r)
        if pid:
            out[pid][r["resourceType"]].append(r)
    return {pid: dict(v) for pid, v in out.items() if "Patient" in v}


def load_bundles(directory: str | Path) -> list[dict]:
    res = []
    for f in sorted(Path(directory).glob("*.json")):
        res.extend(e["resource"] for e in json.loads(f.read_text(encoding="utf-8"))["entry"])
    return res


def load_fhir(client: FhirClient | None = None) -> list[dict]:
    """Po pacientech přes Patient/{id}/$everything (paralelně). Hromadný search po typech nejde: IRIS odmítne
    každý dotaz s > 1000 výsledky (HTTP 413 SearchTooCostly) a Observation je ~5 800."""
    own = client is None
    client = client or FhirClient()
    try:
        ids = [p["id"] for p in client.search("Patient", {"_elements": "id"}, max_pages=50)]
        with ThreadPoolExecutor(max_workers=8) as pool:  # httpx.Client je thread-safe
            parts = list(pool.map(lambda pid: client.search(f"Patient/{pid}/$everything", max_pages=50), ids))
        seen: set[tuple[str, str]] = set()
        out = []
        for r in (r for part in parts for r in part):
            key = (r["resourceType"], r["id"])
            if key not in seen and r["resourceType"] in TYPES:
                seen.add(key)
                out.append(r)
        return out
    finally:
        if own:
            client.close()


def snapshot(force: bool = False) -> Grouped:
    s = get_settings()
    with _lock:
        if not force and _cache["data"] is not None and time.time() - _cache["at"] < s.snapshot_ttl_s:
            return _cache["data"]
    try:
        resources = load_bundles(s.bundles_dir) if s.data_source == "bundles" else load_fhir()
    except (FhirError, httpx.HTTPError) as e:
        # Výpadek IRIS: poslední známý snímek je lepší než prázdná obrazovka. Bez něj 503 (ne 500).
        with _lock:
            if _cache["data"] is not None:
                log.warning("FHIR nedostupný, vracím snímek starý %.0f s: %s", time.time() - _cache["at"], e)
                return _cache["data"]
        raise HTTPException(503, "Úložiště pacientských dat (FHIR, IRIS) je nedostupné.") from e
    data = group(resources)
    with _lock:
        _cache.update(at=time.time(), data=data)
    return data


def invalidate() -> None:
    with _lock:
        _cache["at"] = 0.0  # data zůstanou jako záloha při výpadku FHIR (snapshot)


def demo_today(data: Grouped) -> date:
    """„Dnešek“ pro výpočty: CLOCK_TODAY z env, jinak den po poslední noci v datech (syntetická data stárnou,
    bez toho by po pár dnech měli všichni pacienti varování „nepoužívá“). Nikdy později než skutečný dnešek."""
    s = get_settings()
    if s.clock_today:
        return date.fromisoformat(s.clock_today)
    last = None
    for res in data.values():
        for o in res.get("Observation", []):
            if (o.get("code", {}).get("coding") or [{}])[0].get("code") == "pap-night":
                d = o["effectiveDateTime"][:10]
                last = d if last is None or d > last else last
    real = date.today()
    return min(date.fromisoformat(last) + timedelta(days=1), real) if last else real
