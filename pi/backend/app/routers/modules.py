"""Moduly dlouhodobého sledování (docs/30): seznam modulů a souhrn modulů u pacienta."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.modules import base, registry
from app.services import datastore

router = APIRouter(tags=["modules"])


def _out(m: base.Module) -> dict:
    return {"id": m.id, "label": m.label, "description": m.description, "clouds": list(m.clouds),
            "metrics": [{"code": x.code, "label": x.label, "unit": x.unit} for x in m.metrics],
            "adherence": {"min_hours": m.min_hours, "good_pct": m.good_pct, "source": m.adherence_source,
                          "verified": m.adherence_verified},
            "thresholds": [{"code": t.code, "metric": t.metric, "op": t.op, "value": t.value, "source": t.source,
                            "verified": t.verified} for t in m.thresholds]}


@router.get("/modules")
def list_modules() -> list[dict]:
    return [_out(m) for m in registry.MODULES.values()]


@router.get("/patients/{pid}/modules")
def patient_modules(pid: str) -> list[dict]:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    today = datastore.demo_today(data)
    return [{**_out(m), **base.summary(data[pid], m, today)} for m in registry.for_patient(data[pid])]
