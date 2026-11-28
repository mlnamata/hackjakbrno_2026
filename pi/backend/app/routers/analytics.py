"""Benchmark centra vs. populace VoZP (docs/15, #19). Agregáty VoZP: app/seed/vozp_agregaty.json
(kopie data/externi/vozp_agregaty.json, shodu hlídá test). Ukazatele centra se počítají ze stejného snímku FHIR."""

from __future__ import annotations

import json
import sqlite3
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from statistics import mean, median

from fastapi import APIRouter, Query

from app import store
from app.config import get_settings
from app.domain import time_saved
from app.fhir import records
from app.modules.registry import is_sleep_patient
from app.services import datastore
from app.services.patient_view import PatientView, is_ess_response

router = APIRouter(prefix="/analytics", tags=["analytics"])
VOZP = Path(__file__).resolve().parents[1] / "seed/vozp_agregaty.json"
COMORBIDITIES = [("I10", "komorbidita_hypertenze_I10_I15_pct", "Hypertenze"),
                 ("E11", "komorbidita_diabetes_E10_E14_pct", "Diabetes"),
                 ("E66", "komorbidita_obezita_E66_pct", "Obezita"),
                 ("I48", "komorbidita_fibrilace_I48_pct", "Fibrilace síní")]


def _pct(n: int, total: int) -> float | None:
    return round(100 * n / total, 1) if total else None


def center_metrics(views: list[PatientView]) -> dict:
    rows = [v.row() for v in views]
    pap = [v for v in views if v.issued]
    waits = []
    for v in pap:
        pg = [r for r in v.reports if r["code"]["coding"][0]["code"] == "pg"]
        if pg:
            waits.append((v.issued - date.fromisoformat(pg[0]["effectiveDateTime"][:10])).days)
    codes = [{c["code"]["coding"][0]["code"][:3] for c in v.r.get("Condition", [])} for v in views]
    ages = [r["age"] for r in rows if r["age"] is not None]
    out = {"pacientu": len(rows), "muzi_pct": _pct(sum(r["sex"] == "male" for r in rows), len(rows)),
           "vek_prumer": round(mean(ages), 1) if ages else None,
           "dg_G473_pct": _pct(sum("G47" in c for c in codes), len(rows)),
           "s_pristrojem_pct": _pct(len(pap), len(rows)),
           "dny_k_pristroji_median": median(waits) if waits else None,
           "adherence_nedostatecna_pct": _pct(sum(r["adherence_category"] == "poor" for r in rows if r["on_pap"]),
                                              len(pap))}
    for icd, key, _ in COMORBIDITIES:
        out[key] = _pct(sum(icd in c for c in codes), len(rows))
    return out


@router.get("/cohort")
def cohort(ahi_min: float | None = None, ahi_max: float | None = None, adherence_max: float | None = None,
           adherence_min: float | None = None, age_min: int | None = None, age_max: int | None = None,
           on_pap: bool | None = None, severity: str = "") -> list[dict]:
    """Kohorta pro výzkum (docs/04 §5.8): [PatientRow]. Pacient bez hodnoty filtru (např. bez PAP) filtrem neprojde."""
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    rows = [PatientView(res, today).row() for _, res in sorted(data.items()) if is_sleep_patient(res)]

    def within(v, lo, hi) -> bool:
        if lo is None and hi is None:
            return True
        return v is not None and (lo is None or v >= lo) and (hi is None or v <= hi)

    return [r for r in rows if within(r["ahi_diag"], ahi_min, ahi_max)
            and within(r["adherence_30d_pct"], adherence_min, adherence_max) and within(r["age"], age_min, age_max)
            and (on_pap is None or r["on_pap"] == on_pap) and (not severity or r["severity"] in severity.split(","))]


@router.get("/benchmark")
def benchmark() -> dict:
    vozp = json.loads(VOZP.read_text(encoding="utf-8"))
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    center = center_metrics([PatientView(res, today) for res in data.values() if is_sleep_patient(res)])
    rows = [("Pacientů", "pacientu", "pacientu", "", None),
            ("Muži", "muzi_pct", "muzi_pct", "%", None),
            ("Věk průměr", "vek_prumer", "vek_prumer", "let", "VoZP je mladší a mužská populace"),
            ("Dg G47.3", "dg_G473_pct", "dg_G473_pct", "%", None),
            ("S přístrojem PAP", "s_pristrojem_pct", "s_pristrojem_pct", "%", None),
            ("Dny od diagnostiky k přístroji (medián)", "dny_k_pristroji_median", "dny_k_pristroji_median", "dní",
             None),
            ("Nedostatečná adherence / bez aktivity ve 2. roce", "adherence_nedostatecna_pct", "bez_aktivity_rok2_pct",
             "%", "VoZP: proxy přerušení terapie (bez příslušenství i telemetrie ve 2. roce), "
            "centrum: < 50 % nocí ≥ 4 h")]
    rows += [(label, key, key, "%", None) for _, key, label in COMORBIDITIES]
    return {"source": "VoZP „Spánkové poruchy“, Hack jak Brno 2026, agregáty za celou kohortu (docs/15)",
            "today": today.isoformat(), "vozp": vozp, "center": center,
            "comparison": [{"label": label, "center": center.get(ck), "vozp": vozp.get(vk), "unit": unit, "note": note}
                           for label, ck, vk, unit, note in rows]}


IMPORT_ACTIVITY = {"nox": "diagnostics_import", "prismacloud": "pap_import", "prismats": "pap_import",
                   "airview": "pap_import"}


def saved_events(since: date | None = None) -> list[str]:
    """Jen akce provedené v ClinicFlow (ne historická syntetická data): dotazníky ESS ve FHIR bez tagu synthetic,
    potvrzené importy (SQLite stav aplikace) a finalizované zprávy (FHIR)."""
    out = []
    for res in datastore.snapshot().values():
        for qr in filter(is_ess_response, res.get("QuestionnaireResponse", [])):
            synthetic = any(t.get("code") == "synthetic" for t in qr.get("meta", {}).get("tag", []))
            if not synthetic and (since is None or qr.get("authored", "")[:10] >= since.isoformat()):
                out.append("questionnaire")
    try:
        with sqlite3.connect(get_settings().db_path) as conn:
            for kind, created in conn.execute("SELECT kind, created_at FROM imports WHERE status='imported'"):
                if kind in IMPORT_ACTIVITY and (since is None or created[:10] >= since.isoformat()):
                    out.append(IMPORT_ACTIVITY[kind])
    except sqlite3.OperationalError:  # tabulka ještě nevznikla (žádný import)
        pass
    for res in records.find("Basic", "report"):  # zprávy jsou ve FHIR (#82)
        created = store._created_at(res)[:10]
        final = (records.row_of(res) or {}).get("status") == "final"
        if final and (since is None or created >= since.isoformat()):
            out.append("report")
    return out


@router.get("/time-saved")
def time_saved_endpoint(period: str = Query("today", pattern="^(today|week|all)$")) -> dict:
    today = datetime.now(UTC).date()  # akce v ClinicFlow mají skutečný čas, ne „den dema“
    since = {"today": today, "week": today - timedelta(days=6), "all": None}[period]
    return {"period": period, **time_saved.compute(saved_events(since))}
