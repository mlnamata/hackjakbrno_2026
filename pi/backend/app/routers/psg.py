"""Noční protokol spánkového technika (#51): zápis na tabletu, uložení do FHIR (QuestionnaireResponse),
vazba na zprávu z titrace. Údaje o pacientovi jen pseudonym, RČ a jméno papírový formulář nese v MPI."""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException

from app import store
from app.domain.psg_protocol import PsgProtocol, summarize
from app.fhir.client import FhirClient, FhirError
from app.fhir.psg_protocol import build_response
from app.services import datastore

router = APIRouter(tags=["psg-protocol"])


def _check_patient(pid: str) -> None:
    if pid not in datastore.snapshot():
        raise HTTPException(404, "patient_not_found")


@router.post("/patients/{pid}/psg-protocol")
def create(pid: str, body: PsgProtocol) -> dict:
    _check_patient(pid)
    p = body.model_dump(mode="json")
    protocol_id = store.add_psg_protocol(pid, p["measured_on"], p)
    resource = build_response(pid, protocol_id, p)
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction([resource])
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox
        store.add_outbox("fhir-transaction", [resource], error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    return {"id": protocol_id, "stored": stored, "missing": _missing(p), "summary": summarize(p)["text"]}


@router.get("/patients/{pid}/psg-protocols")
def list_for_patient(pid: str) -> list[dict]:
    _check_patient(pid)
    return [{"id": r["id"], "measured_on": r["measured_on"], "exam": r["payload"]["exam"],
             "rows": len(r["payload"].get("rows") or []), "conclusion": r["payload"].get("conclusion")}
            for r in store.list_psg_protocols(pid)]


@router.get("/psg-protocols/{protocol_id}")
def get(protocol_id: str) -> dict:
    r = store.get_psg_protocol(protocol_id)
    if not r:
        raise HTTPException(404, "protocol_not_found")
    return {"id": r["id"], "patient_id": r["patient_id"], **r["payload"]}


def _missing(p: dict) -> list[str]:
    """Co technik nevyplnil a ve zprávě bude „údaj chybí“ (nic se nedomýšlí)."""
    checks = {
        "souhlas s audio a video záznamem": p.get("av_consent"), "typ masky": p.get("mask_type"),
        "nastavení ventilace": (p.get("ventilation") or {}).get("mode"), "podpis pacienta": p.get("patient_signed"),
        "kdo přístroj zapojil": (p.get("connected") or {}).get("by"), "noční zápis po 45 minutách": p.get("rows"),
        "závěr technika": p.get("conclusion"),
    }
    return [k for k, v in checks.items() if not v]
