"""Most do MDTcore (docs/07 §3, #18): odeslání souhrnu spánku a schránka simulátoru pro stránku /integrace."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app import store
from app.config import get_settings
from app.connectors import mdtcore
from app.services import datastore
from app.services.patient_view import PatientView

router = APIRouter(tags=["connectors"])


@router.get("/connectors/mdtcore")
def info() -> dict:
    s = get_settings()
    return {"id": mdtcore.ID, "name": "MDTcore (onkologické konzilium, FHIR R4)",
            "target": s.mdtcore_fhir_url or "simulátor", "patient_map": mdtcore.patient_map()}


@router.post("/connectors/mdtcore/send")
def send(patient_id: str) -> dict:
    mdt_pid = mdtcore.patient_map().get(patient_id)
    if not mdt_pid:
        raise HTTPException(404, "patient_not_mapped")  # bez párování nic neposíláme (MPI, docs/07 §3)
    data = datastore.snapshot()
    if patient_id not in data:
        raise HTTPException(404, "patient_not_found")
    d = mdtcore.send(PatientView(data[patient_id], datastore.demo_today(data)), mdt_pid)
    return {"nis": d.nis, "status": d.status, "content_type": d.content_type, "delivery_id": d.delivery_id,
            "mdtcore_patient_id": mdt_pid, "payload_preview": d.payload_preview}


@router.get("/sim/mdtcore/inbox")
def inbox(limit: int = 20) -> list[dict]:
    return store.list_deliveries(mdtcore.ID, limit)
