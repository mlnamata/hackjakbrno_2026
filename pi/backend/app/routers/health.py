import httpx
from fastapi import APIRouter

from app import store
from app.config import get_settings
from app.connectors import registry
from app.fhir import records
from app.fhir.client import FhirClient, FhirError, fhir_available

router = APIRouter(tags=["health"])


def replay_outbox(client: FhirClient) -> None:
    """Dosype do FHIR zápisy, které při výpadku skončily v outboxu (D-09). Zápisy jsou PUT, opakování neškodí."""
    # ponytail: dosypání veze health (Docker healthcheck ho volá každých 30 s). Vlastní worker, až outbox
    # ponese víc než nouzové zápisy z tabletu.
    for row in store.pending_outbox():
        try:
            client.transaction(row["payload"])
        except httpx.HTTPError:
            return  # FHIR zase nedostupný, zkusíme při dalším health
        except FhirError as e:
            # server zápis odmítl: neblokuj frontu, nech k ruční kontrole
            store.mark_outbox(row["id"], "failed", str(e)[:500])
            continue
        store.mark_outbox(row["id"], "sent")
        records.drop_cache()  # dosypané záznamy z tabletu ať jsou vidět hned


@router.get("/health")
def health() -> dict:
    """Veřejný (bez tokenu): stav backendu, FHIR serveru a aktivní NIS konektor."""
    client = FhirClient(timeout=3.0)  # Docker healthcheck má limit 5 s
    try:
        fhir = "ok" if fhir_available(client) else "down"
        if fhir == "ok":
            replay_outbox(client)
    finally:
        client.close()
    return {"status": "ok", "fhir": fhir, "version": get_settings().app_version, "nis_active": registry.get_active_id()}
