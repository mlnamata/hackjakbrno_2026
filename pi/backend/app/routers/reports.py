"""Zprávy: koncept ze šablony, úpravy, finalizace do FHIR, export a odeslání do NIS (docs/04 §5.6–5.7)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import PlainTextResponse, Response
from pydantic import BaseModel

from app import store
from app.ai import draft as ai_draft
from app.auth import staff_name
from app.connectors import registry
from app.connectors.base import ClinicalReport
from app.connectors.nis_a_hl7v2 import build_oru_r01
from app.connectors.nis_b_fhir import build_bundle
from app.fhir.client import FhirClient, FhirError
from app.reports import render
from app.reports.pdf import render_pdf
from app.services import datastore
from app.services.patient_view import PatientView

router = APIRouter(tags=["reports"])
OBS_LABELS = {"ahi": ("AHI", "/h"), "odi": ("ODI", "/h"), "t90": ("T90", "%"), "spo2-mean": ("SpO2 průměr", "%"),
              "spo2-min": ("SpO2 minimum", "%"), "si": ("Snore index", "%"), "tst": ("TST", "min")}


@router.get("/report-templates")
def templates() -> list[dict]:
    return [{"id": k, "title": v} for k, v in render.TEMPLATES.items()]


class CreateIn(BaseModel):
    patient_id: str
    template: str


def _get(report_id: str) -> dict:
    r = store.get_report(report_id)
    if r is None:
        raise HTTPException(404, "report_not_found")
    return r


@router.post("/reports")
def create(body: CreateIn) -> dict:
    data = datastore.snapshot()
    if body.patient_id not in data:
        raise HTTPException(404, "patient_not_found")
    v = PatientView(data[body.patient_id], datastore.demo_today(data))
    try:
        rep = render.build(v, body.template)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    prefix = f"{v.id}-rep-{datetime.now(UTC).strftime('%Y%m%d')}-"
    rep["id"] = f"{prefix}{store.count_reports(prefix) + 1:02d}"
    rep["text_mono"] = render.rebuild_text(rep, rep["display"])
    store.save_report(rep)
    return rep


@router.get("/patients/{pid}/reports")
def list_for_patient(pid: str) -> list[dict]:
    return [{k: r[k] for k in ("id", "template", "title", "status")} for r in store.list_reports(pid)]


@router.get("/reports/{report_id}")
def get(report_id: str) -> dict:
    return _get(report_id)


class UpdateIn(BaseModel):
    sections: list[dict]


@router.put("/reports/{report_id}")
def update(report_id: str, body: UpdateIn) -> dict:
    rep = _get(report_id)
    if rep["status"] == "final":
        raise HTTPException(409, "report_final")
    old = {s["key"]: s for s in rep["sections"]}
    for s in body.sections:
        if s["key"] in old and s.get("text") is not None and s["text"] != old[s["key"]]["text"]:
            old[s["key"]]["text"] = s["text"]
            old[s["key"]]["edited"] = True
    rep["text_mono"] = render.rebuild_text(rep, rep["display"])
    store.save_report(rep)
    return rep


class AiDraftIn(BaseModel):
    section_keys: list[str]


@router.post("/reports/{report_id}/ai-draft")
def ai_draft_sections(report_id: str, body: AiDraftIn) -> dict:
    """AI návrh vybraných sekcí: text se přepíše návrhem, sekce dostane `ai: true` a čeká na potvrzení lékařem."""
    rep = _get(report_id)
    if rep["status"] == "final":
        raise HTTPException(409, "report_final")
    keys = {s["key"] for s in rep["sections"]}
    unknown = [k for k in body.section_keys if k not in keys]
    if not body.section_keys or unknown:
        raise HTTPException(422, {"error": "unknown_section", "keys": unknown})
    model = None
    for s in rep["sections"]:
        if s["key"] in body.section_keys:
            try:
                s["text"], model = ai_draft.draft_section(rep, s["key"])
            except (httpx.HTTPError, KeyError, IndexError) as e:  # model nedostupný nebo nečekaná odpověď
                raise HTTPException(502, {"error": "ai_unavailable", "detail": str(e)[:200]}) from e
            s["ai"], s["edited"] = True, False
    rep["provenance"]["ai_model"] = model
    rep["text_mono"] = render.rebuild_text(rep, rep["display"])
    store.save_report(rep)
    return rep


def _clinical(rep: dict) -> ClinicalReport:
    obs = []
    data = datastore.snapshot()
    res = data.get(rep["patient_id"], {})
    by_id = {o["id"]: o for o in res.get("Observation", [])}
    for src in rep["provenance"]["sources"]:
        if src.startswith("DiagnosticReport/"):
            rid = src.split("/", 1)[1]
            for code, (label, unit) in OBS_LABELS.items():
                o = by_id.get(f"{rid}-{code}")
                if o and "valueQuantity" in o:
                    obs.append({"code": code, "display": label, "value": o["valueQuantity"]["value"], "unit": unit})
    return ClinicalReport(report_id=rep["id"], patient_id=rep["patient_id"], patient_display=rep["display"],
                          title=rep["title"], authored=datetime.now(UTC).isoformat(timespec="seconds"),
                          author=rep.get("signed_by") or "Spánkové centrum FN Brno",
                          sections=[{"key": s["key"], "title": s["title"], "text": s["text"]} for s in rep["sections"]],
                          observations=obs, text_mono=rep["text_mono"])


class FinalizeIn(BaseModel):
    signed_by: str = "lékař (demo)"
    confirm_incomplete: bool = False  # lékař potvrdil finalizaci i přes chybějící podklady (varování blocking)


@router.post("/reports/{report_id}/finalize")
def finalize(report_id: str, body: FinalizeIn, request: Request) -> dict:
    rep = _get(report_id)
    if rep["status"] == "final":
        raise HTTPException(409, "already_final")
    signer = staff_name(request) or body.signed_by
    blocking = [w for w in rep.get("warnings", []) if w.get("blocking")]
    if blocking and not body.confirm_incomplete:
        raise HTTPException(409, {"error": "incomplete_confirm_required", "missing": [w["text"] for w in blocking]})
    rep["status"], rep["signed_by"] = "final", signer
    cr = _clinical(rep)
    resources = [e["resource"] for e in build_bundle(cr)["entry"]]
    resources[0]["attester"] = [{"mode": "legal", "party": {"display": signer}}]
    if any(s.get("ai") for s in rep["sections"]):
        resources[0].setdefault("meta", {})["security"] = [
            {"system": "http://terminology.hl7.org/CodeSystem/v3-ObservationValue", "code": "AIAST"}]
        aiast = resources[0]["meta"]["security"]
        resources.append({"resourceType": "Provenance", "id": f"{rep['id']}-prov", "meta": {"security": aiast},
                          "target": [{"reference": f"Composition/{rep['id']}"}],
                          "recorded": datetime.now(UTC).isoformat(timespec="seconds"),
                          "activity": {"text": "AI návrh potvrzen lékařem"},
                          "agent": [{"type": {"text": "verifier"}, "who": {"display": signer}},
                                    {"type": {"text": "author"}, "who": {"display": "AI návrh textu (ClinicFlow)"}}]})
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction(resources)
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:
        store.add_outbox("fhir-transaction", resources, error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    store.save_report(rep)
    return {"status": "final", "stored": stored, "composition_id": f"Composition/{rep['id']}"}


@router.get("/reports/{report_id}/export")
def export(report_id: str, format: Literal["text", "pdf", "fhir", "hl7"] = "text") -> Response:
    rep = _get(report_id)
    if format == "text":
        return PlainTextResponse(rep["text_mono"])
    if format == "pdf":  # #24: text_mono 1:1, font s diakritikou
        try:
            body = render_pdf(rep.get("title") or "Zpráva", rep["text_mono"])
        except RuntimeError as e:
            raise HTTPException(503, "pdf_font_missing") from e
        return Response(body, media_type="application/pdf",
                        headers={"Content-Disposition": f'attachment; filename="{report_id}.pdf"'})
    cr = _clinical(rep)
    if format == "hl7":
        return PlainTextResponse(build_oru_r01(cr).replace("\r", "\n"))
    return Response(json.dumps(build_bundle(cr), ensure_ascii=False, indent=2), media_type="application/fhir+json")


class SendIn(BaseModel):
    nis: Literal["nis-a", "nis-b"] | None = None


@router.post("/reports/{report_id}/send")
def send(report_id: str, body: SendIn) -> dict:
    rep = _get(report_id)
    d = registry.get(body.nis).send_report(_clinical(rep))
    return {"nis": d.nis, "status": d.status, "content_type": d.content_type, "delivery_id": d.delivery_id,
            "payload_preview": d.payload_preview}


