"""Vyhledávání (docs/04 §5.8): podobní pacienti a sémantické hledání ve zprávách nad IRIS Vector Search (#47)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services import vector_search

router = APIRouter(prefix="/search", tags=["search"])


@router.get("/similar")
def similar(patient_id: str, top: int = Query(5, ge=1, le=20)) -> dict:
    out = vector_search.similar_patients(patient_id, top)
    if out is None:
        raise HTTPException(404, "patient_not_found")
    return out


@router.get("/reports")
def reports(q: str = Query(..., min_length=2, max_length=300), top: int = Query(5, ge=1, le=20)) -> dict:
    return vector_search.search_reports(q, top)


@router.post("/reindex")
def reindex() -> dict:
    return vector_search.reindex()
