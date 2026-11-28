"""Dokumenty z „Tvorby dokumentu“ (web /pacienti/{id}/dokument): lékař si prohlédne náhled finálního textu
a po potvrzení se dokument uloží do záznamu pacienta jako FHIR DocumentReference (text/plain), který je zároveň
záznam aplikace (store.add_document). Při výpadku FHIR 503, nic se neztratí ani nezapíše jinam."""

from __future__ import annotations

import base64
from datetime import UTC, date, datetime

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app import store
from app.auth import staff_name
from app.fhir import codes as c
from app.fhir import records
from app.services import datastore

router = APIRouter(tags=["documents"])


class DocumentIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    date: date
    text: str = Field(min_length=1, max_length=100_000)
    signed_by: str = Field(default="lékař", max_length=80)
    ai: bool = False  # obsahuje AI návrh potvrzený lékařem → meta.security AIAST (AGENTS.md §3)
    # přepis přílohy (OCR fotky od pacienta): odkaz na zdrojový DocumentReference souboru
    source_file: str | None = Field(default=None, pattern=r"^[A-Za-z0-9.\-]{1,64}$")


def resource(doc_id: str, pid: str, body: DocumentIn, now: str) -> dict:
    title, signed = records.bmp(body.title), records.bmp(body.signed_by)  # IRIS odmítne znaky mimo BMP (emoji)
    res = {"resourceType": "DocumentReference", "id": doc_id, "status": "current", "docStatus": "final",
           "type": {"text": title}, "subject": {"reference": f"Patient/{pid}"}, "date": now,
           "author": [{"display": signed}], "description": title,
           "meta": {"tag": [{"system": f"{c.BASE}/tag", "code": "doc-builder"}]},
           "content": [{"attachment": {"contentType": "text/plain; charset=utf-8", "language": "cs",
                                       "title": title, "creation": body.date.isoformat(),
                                       "data": base64.b64encode(body.text.encode()).decode()}}]}
    if body.source_file:
        res["relatesTo"] = [{"code": "transforms", "target": {"reference": f"DocumentReference/{body.source_file}"}}]
    if body.ai:
        res["meta"]["security"] = [{"system": "http://terminology.hl7.org/CodeSystem/v3-ObservationValue",
                                    "code": "AIAST"}]
    return res


def provenance(doc_id: str, body: DocumentIn, now: str) -> dict:
    return {"resourceType": "Provenance", "id": f"{doc_id}-prov", "recorded": now,
            "meta": {"security": [{"system": "http://terminology.hl7.org/CodeSystem/v3-ObservationValue",
                                   "code": "AIAST"}]},
            "target": [{"reference": f"DocumentReference/{doc_id}"}],
            "activity": {"text": "AI návrh potvrzen lékařem"},
            "agent": [{"type": {"text": "verifier"}, "who": {"display": records.bmp(body.signed_by)}},
                      {"type": {"text": "author"}, "who": {"display": "AI návrh textu (ClinicFlow)"}}]}


@router.post("/patients/{pid}/documents")
def save_document(pid: str, body: DocumentIn, request: Request) -> dict:
    if pid not in datastore.snapshot():
        raise HTTPException(404, "patient_not_found")
    role = request.headers.get("x-staff-role")
    if body.ai and role and role not in {"doctor", "admin", "demo"}:
        raise HTTPException(403, "ai_requires_doctor")  # AI text do záznamu potvrzuje jen lékař
    body.signed_by = staff_name(request) or body.signed_by
    now = datetime.now(UTC).isoformat(timespec="seconds")
    prefix = f"{pid}-doc-{now[:10].replace('-', '')}-"
    doc_id = f"{prefix}{store.count_documents(prefix) + 1:02d}"
    store.add_document({"id": doc_id, "patient_id": pid, "title": body.title, "date": body.date.isoformat(),
                        "text": body.text, "signed_by": body.signed_by, "stored": "fhir"},
                       resource(doc_id, pid, body, now), *([provenance(doc_id, body, now)] if body.ai else []))
    return {"id": doc_id, "fhir_id": f"DocumentReference/{doc_id}", "stored": "fhir"}


@router.get("/patients/{pid}/documents")
def list_documents(pid: str) -> list[dict]:
    return store.list_documents(pid)
