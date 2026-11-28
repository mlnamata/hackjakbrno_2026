"""Pacienti, varování a analytika nad snímkem FHIR dat (docs/04 §5.3, §5.4, §5.8)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app import store
from app.routers.analytics import time_saved_endpoint
from app.services import datastore, intake
from app.services.patient_view import PatientView

router = APIRouter(tags=["patients"])


def _views() -> tuple[list[PatientView], str]:
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    return [PatientView(res, today) for _, res in sorted(data.items())], today.isoformat()


def _view(pid: str) -> PatientView:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    return PatientView(data[pid], datastore.demo_today(data))


class IntakeIn(BaseModel):
    rc: str


@router.post("/patients")
def intake_patient(body: IntakeIn) -> dict:
    """Příjem pacienta podle RČ z aktivního NIS (existující se najde přes MPI, nový se založí)."""
    try:
        return intake.intake(body.rc)
    except intake.IntakeError as e:
        raise HTTPException(e.status, e.code) from e


class DrivingIn(BaseModel):
    status: str  # none | b | professional


@router.get("/patients/{pid}/driving")
def get_driving(pid: str) -> dict:
    _view(pid)
    return {"patient_id": pid, "status": store.get_attr(pid, "driving") or "unknown"}


@router.put("/patients/{pid}/driving")
def put_driving(pid: str, body: DrivingIn) -> dict:
    """Řízení vozidla (žádné / skupina B / profesionální řidič) pro pravidlo `driving_risk`."""
    _view(pid)
    if body.status not in ("none", "b", "professional", "unknown"):
        raise HTTPException(422, "invalid_status")
    store.set_attr(pid, "driving", None if body.status == "unknown" else body.status)
    return {"patient_id": pid, "status": body.status}


@router.get("/patients")
def list_patients(q: str = "", severity: str = "", adherence: str = "", has_alerts: bool = False,
                  new_on_pap: bool = False) -> list[dict]:
    views, _ = _views()
    rows = [v.row() for v in views]
    if q:
        rows = [r for r in rows if q.lower() in r["display"].lower()]
    if severity:
        rows = [r for r in rows if r["severity"] == severity]
    if adherence:
        rows = [r for r in rows if r["adherence_category"] == adherence]
    if has_alerts:
        rows = [r for r in rows if r["alerts"]]
    if new_on_pap:
        rows = [r for r in rows if r["new_on_pap"]]
    return rows


@router.get("/patients/{pid}")
def patient_detail(pid: str) -> dict:
    return _view(pid).detail()


@router.get("/patients/{pid}/timeline")
def patient_timeline(pid: str) -> list[dict]:
    return _view(pid).timeline()


@router.get("/patients/{pid}/observations")
def patient_observations(pid: str, code: str = "ess-total,ahi,bmi") -> dict:
    return _view(pid).observations([c.strip() for c in code.split(",") if c.strip()])


@router.get("/patients/{pid}/pap/nightly")
def pap_nightly(pid: str, days: int = Query(90, ge=1, le=730)) -> list[dict]:
    return _view(pid).nightly(days)


@router.get("/patients/{pid}/pap/summary")
def pap_summary(pid: str, days: int = Query(30, ge=1, le=730)) -> dict:
    s = _view(pid).pap_summary(days)
    if s is None:
        raise HTTPException(404, "no_pap_therapy")
    return s


@router.get("/alerts")
def list_alerts(status: str = "open") -> list[dict]:
    views, _ = _views()
    acks = store.alert_acks()
    out = []
    for v in views:
        for a in v.alerts():
            if a["id"] in acks:
                a["status"] = "acknowledged"
                a["acknowledged_at"] = acks[a["id"]]["acked_at"]
                a["note"] = acks[a["id"]]["note"]
            if status == "all" or a["status"] == status:
                out.append(a)
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(out, key=lambda a: (order[a["severity"]], a["patient_id"]))


class AckIn(BaseModel):
    note: str | None = None


@router.post("/alerts/{alert_id}/ack")
def ack_alert(alert_id: str, body: AckIn) -> dict:
    """Potvrzení varování: zůstává v historii se stavem acknowledged (nic nemizí)."""
    at = store.ack_alert(alert_id, body.note)
    return {"id": alert_id, "status": "acknowledged", "acknowledged_at": at, "note": body.note}


@router.get("/analytics/overview")
def analytics_overview() -> dict:
    views, today = _views()
    rows = [v.row() for v in views]
    sev = {k: sum(1 for r in rows if r["severity"] == k) for k in ("mild", "moderate", "severe")}
    adh = {k: sum(1 for r in rows if r["adherence_category"] == k) for k in ("good", "risk", "poor")}
    deltas = [r["ess_delta"] for r in rows if r["ess_delta"] is not None]
    return {"today": today, "patients": len(rows), "on_pap": sum(r["on_pap"] for r in rows),
            "new_on_pap": sum(r["new_on_pap"] for r in rows), "severity": sev, "adherence": adh,
            "ess_mean_change": round(sum(deltas) / len(deltas), 1) if deltas else None,
            "open_alerts": sum(len(r["alerts"]) for r in rows),
            "minutes_saved_estimate": time_saved_endpoint("all")["minutes"]}  # #46, docs/05 §4.8
