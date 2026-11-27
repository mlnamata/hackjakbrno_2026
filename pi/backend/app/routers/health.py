from fastapi import APIRouter

from app.config import get_settings
from app.connectors import registry
from app.fhir.client import FhirClient, fhir_available

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict:
    """Veřejný (bez tokenu): stav backendu, FHIR serveru a aktivní NIS konektor."""
    client = FhirClient(timeout=3.0)  # Docker healthcheck má limit 5 s
    try:
        fhir = "ok" if fhir_available(client) else "down"
    finally:
        client.close()
    return {"status": "ok", "fhir": fhir, "version": get_settings().app_version, "nis_active": registry.get_active_id()}
