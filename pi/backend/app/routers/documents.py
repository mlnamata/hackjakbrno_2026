"""Dokumenty z „Tvorby dokumentu“ (web /pacienti/{id}/dokument): lékař si prohlédne náhled finálního textu
a po potvrzení se dokument uloží do záznamu pacienta jako FHIR DocumentReference (text/plain). Bez FHIR → outbox."""

from __future__ import annotations

import base64
from datetime import UTC, date, datetime

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import store
from app.fhir import codes as c
from app.fhir.client import FhirClient, FhirError
from app.services import datastore

router = APIRouter(tags=["documents"])


class DocumentIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    date: date
    text: str = Field(min_length=1, max_length=100_000)
    signed_by: str = Field(default="lékař", max_length=80)
    ai: bool = False  # obsahuje AI návrh potvrzený lékařem → meta.security AIAST (AGENTS.md §3)


def resource(doc_id: str, pid: str, body: DocumentIn, now: str) -> dict:
    res = {"resourceType": "DocumentReference", "id": doc_id, "status": "current", "docStatus": "final",
           "type": {"text": body.title}, "subject": {"reference": f"Patient/{pid}"}, "date": now,
           "author": [{"display": body.signed_by}], "description": body.title,
           "meta": {"tag": [{"system": f"{c.BASE}/tag", "code": "doc-builder"}]},
           "content": [{"attachment": {"contentType": "text/plain; charset=utf-8", "language": "cs",
                                       "title": body.title, "creation": body.date.isoformat(),
                                       "data": base64.b64encode(body.text.encode()).decode()}}]}
    if body.ai:
        res["meta"]["security"] = [{"system": "http://terminology.hl7.org/CodeSystem/v3-ObservationValue",
                                    "code": "AIAST"}]
    return res


@router.post("/patients/{pid}/documents")
def save_document(pid: str, body: DocumentIn) -> dict:
    if pid not in datastore.snapshot():
        raise HTTPException(404, "patient_not_found")
    now = datetime.now(UTC).isoformat(timespec="seconds")
    prefix = f"{pid}-doc-{now[:10].replace('-', '')}-"
    doc_id = f"{prefix}{store.count_documents(prefix) + 1:02d}"
    res = resource(doc_id, pid, body, now)
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction([res])
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:
        store.add_outbox("fhir-transaction", [res], error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    store.add_document({"id": doc_id, "patient_id": pid, "title": body.title, "date": body.date.isoformat(),
                        "text": body.text, "signed_by": body.signed_by, "stored": stored})
    return {"id": doc_id, "fhir_id": f"DocumentReference/{doc_id}", "stored": stored}


@router.get("/patients/{pid}/documents")
def list_documents(pid: str) -> list[dict]:
    return store.list_documents(pid)
