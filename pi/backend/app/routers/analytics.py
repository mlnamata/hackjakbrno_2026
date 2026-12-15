"""Provozní analytika: počítadlo akcí provedených v MediFlow (ušetřený čas)."""

from __future__ import annotations

import sqlite3
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Query

from app import store
from app.config import get_settings
from app.domain import time_saved
from app.fhir import records
from app.services import datastore
from app.services.patient_view import is_ess_response

router = APIRouter(prefix="/analytics", tags=["analytics"])
IMPORT_ACTIVITY = {"nox": "diagnostics_import", "prismacloud": "pap_import", "prismats": "pap_import",
                   "airview": "pap_import"}


def saved_events(since: date | None = None) -> list[str]:
    """Jen akce provedené v MediFlow (ne historická syntetická data): dotazníky ESS ve FHIR bez tagu synthetic,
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
    today = datetime.now(UTC).date()  # akce v MediFlow mají skutečný čas, ne „den dema“
    since = {"today": today, "week": today - timedelta(days=6), "all": None}[period]
    return {"period": period, **time_saved.compute(saved_events(since))}
