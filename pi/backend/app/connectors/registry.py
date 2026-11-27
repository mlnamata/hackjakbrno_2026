"""Registr konektorů NIS a přepínání aktivního NIS za běhu (demo „přenositelnost“)."""

from __future__ import annotations

from app import store
from app.config import get_settings
from app.connectors.base import NisConnector
from app.connectors.nis_a_hl7v2 import NisAHl7v2Connector
from app.connectors.nis_b_fhir import NisBFhirConnector

CONNECTORS: dict[str, NisConnector] = {c.id: c for c in (NisAHl7v2Connector(), NisBFhirConnector())}


def get_active_id() -> str:
    return store.get_setting("active_nis", get_settings().active_nis) or "nis-a"


def set_active(nis_id: str) -> None:
    if nis_id not in CONNECTORS:
        raise KeyError(nis_id)
    store.set_setting("active_nis", nis_id)


def get(nis_id: str | None = None) -> NisConnector:
    return CONNECTORS[nis_id or get_active_id()]
