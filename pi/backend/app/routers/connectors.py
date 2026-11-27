"""Konektory NIS: seznam, přepnutí aktivního NIS, odeslání testovací zprávy, schránky simulátorů."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app import store
from app.connectors import registry
from app.connectors.base import ClinicalReport

router = APIRouter(tags=["connectors"])


@router.get("/connectors")
def list_connectors() -> list[dict]:
    active = registry.get_active_id()
    return [{"id": c.id, "name": c.name, "description": c.description, "active": c.id == active}
            for c in registry.CONNECTORS.values()]


class ActiveIn(BaseModel):
    nis: Literal["nis-a", "nis-b"]


@router.put("/connectors/active")
def set_active(body: ActiveIn) -> dict:
    registry.set_active(body.nis)
    return {"nis_active": body.nis}


@router.post("/connectors/test-send")
def test_send(nis: str | None = None) -> dict:
    """Pošle ukázkovou zprávu (S001) do zvoleného nebo aktivního NIS. Pro demo a smoke test."""
    if nis and nis not in registry.CONNECTORS:
        raise HTTPException(404, "unknown_nis")
    report = ClinicalReport(
        report_id=f"S001-rep-test-{datetime.now(UTC).strftime('%Y%m%d%H%M%S')}",
        patient_id="S001",
        patient_display="S001 · žena · 72 let",
        title="Zpráva z polygrafického vyšetření",
        authored=datetime.now(UTC).isoformat(timespec="seconds"),
        author="Spánkové centrum FN Brno (demo)",
        sections=[{"key": "zaver", "title": "Závěr",
                   "text": "Těžký stupeň obstrukční spánkové apnoe, ronchopatie, ESS 8 b., obvod krku 34 cm."}],
        observations=[
            {"code": "ahi", "display": "AHI", "value": 38.8, "unit": "/h"},
            {"code": "odi", "display": "ODI", "value": 34.6, "unit": "/h"},
            {"code": "t90", "display": "T90", "value": 17.8, "unit": "%"},
            {"code": "ess-total", "display": "ESS", "value": 8, "unit": "{score}"},
        ],
        text_mono=(
            "Přehled respiračních událostí   Celkem   Počet\n"
            "Apnoe a hypopnoe (AH)            38.8/h    286\n"
            "Obstrukční (OA)                  19.0/h    140\n"
            "Centrální (CA)                    0.4/h      3\n"
            "Hypopnoe                         19.4/h    143\n"
        ),
    )
    d = registry.get(nis).send_report(report)
    return {"nis": d.nis, "status": d.status, "content_type": d.content_type, "delivery_id": d.delivery_id,
            "payload_preview": d.payload_preview}


@router.get("/sim/{nis}/inbox")
def inbox(nis: Literal["nis-a", "nis-b"], limit: int = 20) -> list[dict]:
    return store.list_deliveries(nis, limit)
