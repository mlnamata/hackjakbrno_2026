"""Import diagnostiky z Noxturnalu (PG / PSG titrace) → neutrální náhled (ImportPreview, docs/04 §5.5).

Vstupy: strukturovaný export (JSON, data/vzory/nox_S001_*.json), textový report (TXT) a PDF report s textovou
vrstvou (Noxturnal exportuje PDF digitálně). Sken projde OCR (app/importers/ocr.py), bez tesseractu `needs_ocr`.
Nic se neopravuje: nesoulady jdou do `warnings` (např. TST ≠ součet stadií).
"""

from __future__ import annotations

import io
import json
import re
from dataclasses import dataclass, field
from datetime import date

from app.domain import data_quality
from app.domain.sleep import check_sleep_architecture, parse_hm


@dataclass
class NoxParsed:
    study_type: str  # pg | psg
    recording_date: str | None
    identity: dict  # rc, name, birth_date
    tables: list[dict] = field(default_factory=list)
    values: dict = field(default_factory=dict)
    conclusion: str | None = None
    warnings: list[dict] = field(default_factory=list)
    extraction: str = "parser"
    # celý strukturovaný export (bez identity) pro výsledkový list ve formě FN Brno (#93); jen z JSON exportu
    sheet: dict | None = None


def table(key: str, title: str, columns: list[str], rows: list[list]) -> dict:
    return {"key": key, "title": title, "columns": columns, "rows": rows}


def _ident(p: dict) -> dict:
    name = " ".join(x for x in (p.get("last_name"), p.get("first_name")) if x) or None
    return {"rc": p.get("national_id"), "name": name, "birth_date": p.get("date_of_birth")}


def parse_json(d: dict) -> NoxParsed:
    st = "psg" if str(d.get("study_type", "")).upper() == "PSG" else "pg"
    out = NoxParsed(st, d.get("recording_date"), _ident(d.get("patient", {})), conclusion=d.get("conclusion"))
    out.sheet = {k: v for k, v in d.items() if k not in ("patient", "_simulovano")}
    if st == "pg":
        ev = d.get("respiratory_events", {})
        out.tables.append(
            table(
                "respiracni_udalosti",
                "Přehled respiračních událostí",
                ["Událost", "Celkem /h", "Na zádech", "Na boku", "Počet"],
                [
                    [
                        r["udalost"],
                        r.get("index_celkem_h"),
                        r.get("index_na_zadech_h"),
                        r.get("index_na_boku_h"),
                        r.get("pocet"),
                    ]
                    for r in ev.get("radky", [])
                ],
            )
        )
        ox = d.get("oximetry_pulse", {})
        out.tables.append(
            table(
                "spo2",
                "Saturace a tepová frekvence",
                ["Parametr", "Hodnota"],
                [
                    ["ODI /h", ox.get("odi_h")],
                    ["SpO2 průměr %", ox.get("spo2_prumer_pct")],
                    ["SpO2 min %", ox.get("spo2_min_pct")],
                    ["SpO2 < 90 % (% času)", ox.get("spo2_pod_90_pct")],
                    ["SpO2 < 90 % (min)", ox.get("spo2_pod_90_min")],
                    ["TF průměr /min", ox.get("tf_prumer")],
                ],
            )
        )
        s = d.get("summary", {})
        out.values = {
            "ahi": s.get("ahi"),
            "odi": s.get("odi", ox.get("odi_h")),
            "t90_pct": ox.get("spo2_pod_90_pct"),
            "si_pct": s.get("si_pct"),
            "spo2_mean_pct": ox.get("spo2_prumer_pct"),
            "spo2_min_pct": ox.get("spo2_min_pct"),
        }
        out.warnings += data_quality.check_heart_rate([{"faze": "záznam", "max": ox.get("tf_max"),
                                                         "min": ox.get("tf_min")}])
        if all(r.get("index_na_zadech_h") is None for r in ev.get("radky", [])):
            out.warnings.append(
                {
                    "code": "missing_position",
                    "severity": "low",
                    "text": "Ve zdroji chybí indexy podle polohy (na zádech / na boku).",
                }
            )
    else:
        a = d.get("sleep_architecture", {})
        rt = d.get("respiratory_on_therapy", {})
        out.tables.append(
            table(
                "architektura_spanku",
                "Architektura spánku",
                ["Stadium", "min", "% TST"],
                [[s["stadium"], s["min"], s.get("tst_pct")] for s in a.get("stadia", [])],
            )
        )
        if rt.get("radky_tst_nrem_rem"):
            out.tables.append(
                table(
                    "respirace_na_terapii",
                    "Respirační události na terapii",
                    ["Událost", "TST", "NREM", "REM"],
                    [[r["udalost"], r["tst"], r["nrem"], r["rem"]] for r in rt["radky_tst_nrem_rem"]],
                )
            )
        tst = parse_hm(a["tst_text"]) if a.get("tst_text") else a.get("tst_min")
        out.values = {
            "ahi": rt.get("ahi"),
            "odi": rt.get("odi"),
            "tst_min": tst,
            "trt_min": a.get("trt_min"),
            "sleep_efficiency_pct": a.get("efektivita_pct"),
            "sleep_latency_min": a.get("spankova_latence_min"),
            "rem_latency_min": a.get("rem_latence_min"),
        }
        stages = {s["stadium"]: s["min"] for s in a.get("stadia", [])}
        if stages and tst:
            out.warnings += [
                {"code": "tst_mismatch", "severity": "medium", "text": w}
                for w in check_sleep_architecture(stages, tst).warnings
            ]
        out.warnings += data_quality.check_efficiency(tst, a.get("trt_min"), a.get("efektivita_pct"))
        out.warnings += data_quality.check_heart_rate(d.get("heart_rate", []))
    return out


_NUM = r"(\d+(?:[.,]\d+)?)"


def _f(x: str | None) -> float | None:
    return float(x.replace(",", ".")) if x else None


def parse_text(text: str) -> NoxParsed:
    """Textový report Noxturnalu (PG) – stejná struktura jako PDF po extrakci textu."""

    def grab(pattern: str) -> str | None:
        m = re.search(pattern, text, re.I)
        return m.group(1).strip() if m else None

    rc, name = grab(r"RČ:\s*([\d/ ]{9,12})"), grab(r"Pacient:\s*(.+?)\s{2,}")
    dob = grab(r"Datum narození:\s*(\d{4}-\d{2}-\d{2})")
    rec = grab(r"Datum záznamu:\s*(\d{1,2}\.\d{1,2}\.\d{4})")
    rec_iso = None
    if rec:
        dd, mm, yy = rec.split(".")
        rec_iso = date(int(yy), int(mm), int(dd)).isoformat()
    out = NoxParsed(
        "psg" if re.search(r"polysomnograf", text, re.I) else "pg", rec_iso, {"rc": rc, "name": name, "birth_date": dob}
    )
    rows, in_table = [], False
    for line in text.splitlines():
        if line.startswith("Událost"):
            in_table = True
            continue
        if in_table:
            if not line.strip():
                break
            m = re.match(r"^(.+?)\s{2,}" + _NUM + r"\s+(?:.*?\s)?(\d+)\s*$", line)
            if m:
                rows.append([m.group(1).strip(), _f(m.group(2)), None, None, int(m.group(3))])
    if rows:
        out.tables.append(
            table(
                "respiracni_udalosti",
                "Přehled respiračních událostí",
                ["Událost", "Celkem /h", "Na zádech", "Na boku", "Počet"],
                rows,
            )
        )
    v = {
        "ahi": _f(grab(r"\bAHI\s+" + _NUM)),
        "odi": _f(grab(r"\bODI\s+" + _NUM)),
        "si_pct": _f(grab(r"\bSI\s+" + _NUM)),
        "spo2_mean_pct": _f(grab(r"SpO2 průměr\s+" + _NUM)),
        "spo2_min_pct": _f(grab(r"SpO2 min\s+" + _NUM)),
        "t90_pct": _f(grab(r"SpO2 < 90 %:\s*" + _NUM)),
    }
    out.values = {k: x for k, x in v.items() if x is not None}
    out.tables.append(
        table(
            "spo2",
            "Saturace a tepová frekvence",
            ["Parametr", "Hodnota"],
            [
                ["ODI /h", v["odi"]],
                ["SpO2 průměr %", v["spo2_mean_pct"]],
                ["SpO2 min %", v["spo2_min_pct"]],
                ["SpO2 < 90 % (% času)", v["t90_pct"]],
            ],
        )
    )
    m = re.search(r"Závěr:\s*\n(.+)", text)
    out.conclusion = m.group(1).strip() if m else None
    for key in ("ahi", "odi"):
        if key not in out.values:
            out.warnings.append(
                {"code": "missing_value", "severity": "medium", "text": f"V reportu chybí {key.upper()}."}
            )
    return out


def parse_pdf(data: bytes) -> NoxParsed:
    import pdfplumber

    with pdfplumber.open(io.BytesIO(data)) as pdf:
        text = "\n".join((p.extract_text(layout=True) or "") for p in pdf.pages)
    if len(text.strip()) < 40:
        from app.importers import ocr  # sken: OCR on-prem (#31), bez tesseractu zůstane needs_ocr

        scanned = ocr.pdf_text(data, done=ocr.pg_ready)
        if scanned and ocr.pg_ready(scanned):
            return from_ocr(ocr.parse_pg(scanned))
        p = NoxParsed("pg", None, {"rc": None, "name": None, "birth_date": None}, extraction="none")
        p.warnings.append(
            {
                "code": "needs_ocr",
                "severity": "medium",
                "text": "PDF je sken bez textové vrstvy: potřeba OCR nebo AI extrakce (Gemini).",
            }
        )
        return p
    return parse_text(text)


def from_ocr(r: dict) -> NoxParsed:
    """Výsledek OCR skenu (app/importers/ocr.parse_pg) → náhled; hodnoty vždy k ověření lékařem."""
    v = r["values"]
    out = NoxParsed(r["study_type"], r["recording_date"], r["identity"], values=v, extraction="ocr")
    out.tables.append(table("spo2", "Saturace a tepová frekvence (OCR)", ["Parametr", "Hodnota"],
                            [["ODI /h", v.get("odi")], ["SpO2 průměr %", v.get("spo2_mean_pct")],
                             ["SpO2 min %", v.get("spo2_min_pct")], ["SpO2 < 90 % (% času)", v.get("t90_pct")],
                             ["Výška cm", v.get("height_cm")], ["Váha kg", v.get("weight_kg")]]))
    out.warnings.append({"code": "ocr_review", "severity": "medium",
                         "text": "Hodnoty přečtené OCR ze skenu: před potvrzením je ověřte proti originálu."})
    for key in ("ahi", "odi"):
        if key not in v:
            out.warnings.append({"code": "missing_value", "severity": "medium", "text": f"OCR nenašlo {key.upper()}."})
    return out


def parse(filename: str, data: bytes) -> NoxParsed:
    p = _parse(filename, data)
    p.warnings += data_quality.check_ranges(p.values)  # V3 (#53): nemožné hodnoty u všech vstupů
    return p


def _parse(filename: str, data: bytes) -> NoxParsed:
    name = filename.lower()
    if name.endswith(".json"):
        return parse_json(json.loads(data.decode("utf-8")))
    if name.endswith(".pdf"):
        return parse_pdf(data)
    return parse_text(data.decode("utf-8", errors="replace"))
