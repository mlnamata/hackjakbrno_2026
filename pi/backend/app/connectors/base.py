"""Rozhraní konektoru NIS. Klíčová podmínka zadání: řešení nesmí být svázané s AMIS.

Každý NIS = jedna třída implementující NisConnector. Výběr za běhu: registry.get_active().
Detail a mapování: docs/06_KONEKTORY.md.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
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


@dataclass
class PatientDemographics:
    """Demografie pacienta z NIS (příjem podle RČ). Úplné údaje zůstávají v MPI/FHIR, do UI jde jen maska."""

    rc: str
    family: str
    given: str
    birth_date: str  # YYYY-MM-DD
    sex: str  # male | female
    insurer: str | None = None  # kód pojišťovny
    source: str = ""  # id konektoru
    exchange: str = ""  # surová výměna s NIS (HL7 dotaz a odpověď / FHIR search), jen pro ukázku přenositelnosti


@dataclass
class ScheduledItem:
    """Plánované nebo proběhlé vyšetření pacienta na jiném oddělení nemocnice (z NIS), pro kalendář objednávek."""

    start: str  # YYYY-MM-DDTHH:MM
    end: str
    department: str  # např. Kardiologie
    title: str  # např. Echokardiografie
    category: str  # exam | visit | hospitalization | surgery
    source: str = ""  # id konektoru


class NisConnector(Protocol):
    id: str
    name: str
    description: str

    def send_report(self, report: ClinicalReport) -> Delivery: ...

    def fetch_patient(self, rc: str) -> PatientDemographics | None: ...

    def fetch_schedule(self, rc: str, today: date) -> tuple[list[ScheduledItem], str]:
        """Vyšetření pacienta na jiných odděleních (−30 až +90 dní) a surová výměna s NIS pro ukázku."""
        ...
