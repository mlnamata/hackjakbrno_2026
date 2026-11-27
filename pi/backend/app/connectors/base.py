"""Rozhraní konektoru NIS. Klíčová podmínka zadání: řešení nesmí být svázané s AMIS.

Každý NIS = jedna třída implementující NisConnector. Výběr za běhu: registry.get_active().
Detail a mapování: docs/06_KONEKTORY.md.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class ClinicalReport:
    """Neutrální (na NIS nezávislý) obsah zprávy. Konektor ho převede do formátu svého NIS."""

    report_id: str
    patient_id: str  # pseudonym S001
    patient_display: str  # "S001 · žena · 72 let"
    title: str
    authored: str  # ISO datetime
    author: str
    sections: list[dict] = field(default_factory=list)  # [{"key","title","text"}]
    observations: list[dict] = field(default_factory=list)  # [{"code","display","value","unit"}]
    text_mono: str = ""  # celá zpráva v neproporcionálním písmu (tabulky 1:1)


@dataclass
class Delivery:
    nis: str
    status: str  # delivered | queued | failed
    content_type: str
    payload_preview: str
    delivery_id: int | None = None


class NisConnector(Protocol):
    id: str
    name: str
    description: str

    def send_report(self, report: ClinicalReport) -> Delivery: ...
