"""Importy souborů (docs/04 §5.5)."""

from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app import store
from app.services import imports

router = APIRouter(tags=["imports"])
MAX_BYTES = 15 * 1024 * 1024


@router.post("/imports")
async def upload(file: UploadFile = File(...), kind: str = Form("nox"), patient_id: str | None = Form(None)) -> dict:
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "file_too_large")
    try:
        return imports.create_preview(kind, file.filename or "upload", data, patient_id)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e


@router.get("/imports/{import_id}")
def get_import(import_id: str) -> dict:
    p = store.get_import(import_id)
    if p is None:
        raise HTTPException(404, "import_not_found")
    return p


class ConfirmIn(BaseModel):
    confirmed_by: str = "lékař (demo)"
    patient_id: str | None = None


@router.post("/imports/{import_id}/confirm")
def confirm(import_id: str, body: ConfirmIn) -> dict:
    try:
        return imports.confirm(import_id, body.confirmed_by, body.patient_id)
    except KeyError as e:
        raise HTTPException(404, "import_not_found") from e
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
