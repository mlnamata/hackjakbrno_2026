"""Digitální noční protokol spánkového technika (str. 14–15 podkladu FN Brno, #51).

Pole 1:1 podle papírového „Protokol o polysomnografickém vyšetření“ a nočního listu po 45 minutách.
Model jen validuje a shrnuje; klinickou interpretaci nedělá (shrnutí do zprávy je výčet zapsaných údajů).
"""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

Stage = Literal["W", "1", "2", "3", "R"]
Position = Literal["BK", "R", "L", "PR"]  # zkratky z papíru; výklad (back, right, left, prone) ověřit s technikem
Exam = Literal["diagnostika", "titrace", "autonomni", "vyzkum", "jine"]
EXAM_CS = {"diagnostika": "Diagnostika", "titrace": "Titrace", "autonomni": "Autonomní testování",
           "vyzkum": "Výzkum", "jine": "Jiné"}
POSITION_CS = {"BK": "záda", "R": "pravý bok", "L": "levý bok", "PR": "břicho"}  # výklad zkratek ověřit s technikem
HHMM = r"^([01]\d|2[0-3]):[0-5]\d$"


class PsgRow(BaseModel):
    time: str = Field(pattern=HHMM)
    stage: Stage | None = None
    spo2_max: int | None = Field(default=None, ge=50, le=100)
    spo2_min: int | None = Field(default=None, ge=50, le=100)
    position: Position | None = None
    note: str | None = Field(default=None, max_length=300)
    snoring: bool | None = None


class Ventilation(BaseModel):
    mode: Literal["CPAP", "BiPAP", "ASV"] | None = None
    cpap_pressure: float | None = Field(default=None, ge=3, le=25)
    epr: float | None = Field(default=None, ge=0, le=3)
    ipap: float | None = Field(default=None, ge=3, le=30)
    epap: float | None = Field(default=None, ge=3, le=25)
    asv_epap: float | None = Field(default=None, ge=3, le=25)
    min_ps: float | None = Field(default=None, ge=0, le=20)
    max_ps: float | None = Field(default=None, ge=0, le=30)


class Step(BaseModel):
    by: str | None = Field(default=None, max_length=80)
    time: str | None = Field(default=None, pattern=HHMM)
    comment: str | None = Field(default=None, max_length=300)


class PsgProtocol(BaseModel):
    measured_on: date
    exam: Exam = "titrace"
    exam_other: str | None = Field(default=None, max_length=80)
    height_cm: float | None = Field(default=None, ge=50, le=250)
    weight_kg: float | None = Field(default=None, ge=20, le=350)
    neck_cm: float | None = Field(default=None, ge=20, le=80)
    waist_cm: float | None = Field(default=None, ge=40, le=250)
    hip_cm: float | None = Field(default=None, ge=40, le=250)
    thigh_cm: float | None = Field(default=None, ge=20, le=120)
    bed: int | None = Field(default=None, ge=1, le=5)
    device: str = Field(default="Nox", max_length=40)
    doctor: str | None = Field(default=None, max_length=80)
    pillows: Literal[1, 2] | None = None
    head_raised: bool | None = None
    bp: str | None = Field(default=None, pattern=r"^\d{2,3}/\d{2,3}$")  # TK
    pulse: int | None = Field(default=None, ge=20, le=250)  # P
    temp_c: float | None = Field(default=None, ge=30, le=43)  # TT
    ess: int | None = Field(default=None, ge=0, le=24)
    av_consent: bool = False  # „Pacient je informován a souhlasí… audio i video záznam“
    lights_out: str | None = Field(default=None, pattern=HHMM)
    connected: Step = Field(default_factory=Step)  # Zapojil(a)
    saved: Step = Field(default_factory=Step)  # Uložil(a)
    disconnected: Step = Field(default_factory=Step)  # Odpojil(a)
    rows: list[PsgRow] = Field(default_factory=list, max_length=24)
    eeg: str | None = Field(default=None, max_length=200)
    ecg: str | None = Field(default=None, max_length=200)
    mask_type: Literal["FF", "nasal", "jina"] | None = None
    mask_model: str | None = Field(default=None, max_length=80)
    mask_size: str | None = Field(default=None, max_length=20)
    ventilation: Ventilation = Field(default_factory=Ventilation)
    notes: str | None = Field(default=None, max_length=2000)
    conclusion: str | None = Field(default=None, max_length=1000)
    patient_signed: bool = False
    nurse_signed_by: str | None = Field(default=None, max_length=80)


def ventilation_text(v: dict) -> str | None:
    """Nastavení ventilace jednou větou (jednotky cm H2O jako na papíru), None když nebylo zapsáno."""
    m = v.get("mode")
    if m == "CPAP" and v.get("cpap_pressure") is not None:
        return f"CPAP {v['cpap_pressure']:g} cm H2O" + (f", EPR {v['epr']:g}" if v.get("epr") is not None else "")
    if m == "BiPAP" and v.get("ipap") is not None and v.get("epap") is not None:
        return f"BiPAP IPAP {v['ipap']:g} / EPAP {v['epap']:g} cm H2O"
    if m == "ASV" and v.get("asv_epap") is not None:
        return (f"ASV EPAP {v['asv_epap']:g} cm H2O, PS {v.get('min_ps', 0):g} až {v.get('max_ps', 0):g} cm H2O")
    return None


def summarize(p: dict) -> dict:
    """Shrnutí do zprávy: věty a tabulka noci. Jen zapsané údaje, nic se nedomýšlí (chybějící = „údaj chybí“)."""
    rows = [r for r in p.get("rows", [])
            if r.get("stage") or r.get("position") or r.get("spo2_min") or r.get("note")]
    mins = [r["spo2_min"] for r in rows if r.get("spo2_min") is not None]
    snoring = [r["time"] for r in rows if r.get("snoring")]
    back = sum(1 for r in rows if r.get("position") == "BK")
    other = f" ({p['exam_other']})" if p.get("exam_other") else ""
    parts = [f"Protokol spánkového technika ze dne {p['measured_on']}: {EXAM_CS.get(p['exam'], p['exam'])}{other}, "
             f"přístroj {p.get('device') or 'údaj chybí'}"
             f"{', postel č. ' + str(p['bed']) if p.get('bed') else ''}."]
    if p.get("mask_type"):
        mt = {"FF": "full face", "nasal": "nosní", "jina": "jiná"}[p["mask_type"]]
        parts.append(f"Maska: {mt}{', ' + p['mask_model'] if p.get('mask_model') else ''}"
                     f"{', velikost ' + p['mask_size'] if p.get('mask_size') else ''}.")
    vt = ventilation_text(p.get("ventilation") or {})
    if vt:
        parts.append(f"Ventilace: {vt}.")
    if mins:
        parts.append(f"Nejnižší zapsaná SpO2 {min(mins)} %.")
    if rows:
        parts.append(f"Zápis v {len(rows)} intervalech, poloha na zádech v {back}, chrápání zapsáno v {len(snoring)}.")
    parts.append("Souhlas s audio a video záznamem: " + ("ano." if p.get("av_consent") else "údaj chybí."))
    if p.get("notes"):
        parts.append(f"Důležité informace: {p['notes']}")
    if p.get("conclusion"):
        parts.append(f"Závěr technika: {p['conclusion']}")
    table = {"key": "noc-protokol", "title": "Noční protokol po 45 minutách",
             "columns": ["Čas", "Stage", "SpO2 max", "SpO2 min", "Poloha", "Poznámka"],
             "rows": [[r["time"], r.get("stage") or "", r.get("spo2_max"), r.get("spo2_min"),
                       r.get("position") or "", ("chrápání; " if r.get("snoring") else "") + (r.get("note") or "")]
                      for r in rows]} if rows else None
    return {"text": " ".join(parts), "table": table}
