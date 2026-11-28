"""Parsery nočních dat PAP (docs/06 §3): prismaTS CSV (Löwenstein, prismaCLOUD) a AirView compliance CSV (ResMed).

Formáty jsou simulované podle veřejné dokumentace (data/vzory/*.csv); skutečné názvy sloupců ověřit na prvním
exportu. Tlak z Löwensteinu je v hPa → ukládáme cm[H2O] (1 hPa = 1,01972 cm H2O), zdrojová jednotka jde do varování.
"""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field

from app.domain.sleep import hpa_to_cmh2o, parse_hm

KINDS = {"prismacloud": "prismats", "prismats": "prismats", "airview": "airview"}
CRLF, LF = "\r\n", "\n"


@dataclass
class PapParsed:
    source: str  # prismats | airview
    identity: dict  # {name, birth_date}
    device: dict  # {model, serial}
    nights: list[dict] = field(default_factory=list)  # [{date, usage_h, ahi, leak_p95, …}] cm[H2O], L/min
    warnings: list[dict] = field(default_factory=list)
    report_summary: dict | None = None  # souhrn z PDF reportu (sken → OCR), když chybí noční data
    period: dict | None = None


def _num(s: str | None) -> float | None:
    s = (s or "").strip().replace(",", ".")
    return float(s) if s else None


def _warn(code: str, text: str, severity: str = "medium") -> dict:
    return {"code": code, "severity": severity, "text": text}


def _warn_usage_missing(out: PapParsed) -> None:
    miss = [n["date"] for n in out.nights if n["usage_h"] is None]
    if miss:
        out.warnings.append(_warn("usage_missing", f"Doba užití chybí u {len(miss)} nocí ({', '.join(miss[:5])}"
                                  f"{'…' if len(miss) > 5 else ''}): údaj chybí, adherence je počítá jako noci "
                                  "bez užití. Ověřte v přístroji.", "medium"))


def parse_prismats(data: bytes) -> PapParsed:
    text = data.decode("utf-8-sig").replace(CRLF, LF)  # export z Windows PC (prismaTS) má CRLF
    head, _, table = text.partition(LF + LF)
    meta = dict(line.split(";", 1) for line in head.splitlines() if ";" in line)
    rows = list(csv.DictReader(io.StringIO(table.strip()), delimiter=";"))
    if not rows or "Datum" not in rows[0]:
        raise ValueError("Neplatný prismaTS CSV: chybí tabulka nocí se sloupcem Datum")
    out = PapParsed("prismats", {"name": meta.get("Pacient"), "birth_date": meta.get("Datum narození")},
                    {"model": meta.get("Přístroj"), "serial": meta.get("Sériové číslo"), "manufacturer": "Löwenstein"},
                    warnings=[_warn("unit_converted", "Tlak převeden z hPa na cm H2O (× 1,01972).", "low")])
    for r in rows:
        raw_usage = (r.get("Doba užití [h:mm]") or "").strip()
        usage = parse_hm(raw_usage) / 60 if raw_usage else None  # prázdná buňka = údaj chybí, ne 0
        pm, p90 = _num(r.get("Tlak medián [hPa]")), _num(r.get("Tlak P90 [hPa]"))
        out.nights.append({"date": r["Datum"], "usage_h": round(usage, 2) if usage is not None else None,
                           "ahi": _num(r.get("AHI [1/h]")),
                           "leak_median": _num(r.get("Únik medián [l/min]")),
                           "leak_p95": _num(r.get("Únik P95 [l/min]")),
                           "pressure_median_hpa": pm, "pressure_p90_hpa": p90,
                           "pressure_median": hpa_to_cmh2o(pm) if pm is not None else None,
                           "pressure_p90": hpa_to_cmh2o(p90) if p90 is not None else None,
                           "humidifier": {"ano": True, "ne": False}.get((r.get("Zvlhčovač") or "").strip())})
    _warn_usage_missing(out)
    return out


def parse_airview(data: bytes) -> PapParsed:
    rows = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
    if not rows or "usage_hours" not in rows[0]:
        raise ValueError("Neplatný AirView CSV: chybí sloupec usage_hours")
    r0 = rows[0]
    out = PapParsed("airview", {"name": f"{r0.get('patient_last_name', '')} {r0.get('patient_first_name', '')}".strip(),
                                "birth_date": r0.get("date_of_birth")},
                    {"model": r0.get("device"), "serial": None, "manufacturer": "ResMed"})
    for r in rows:
        out.nights.append({"date": r["date"], "usage_h": _num(r["usage_hours"]), "ahi": _num(r.get("ahi")),
                           "leak_median": None, "leak_p95": _num(r.get("leak_95_l_min")),
                           "pressure_median": _num(r.get("pressure_median_cmh2o")), "pressure_p90": None,
                           "humidifier": None})
    _warn_usage_missing(out)
    if len(rows) <= 30:
        out.warnings.append(_warn("short_history", "AirView drží podrobná data jen 30 dní (AirSense 11: 90): "
                                                   "importujte aspoň jednou týdně.", "low"))
    return out


def validate(p: PapParsed) -> None:
    """Nesoulady jen hlásí (AGENTS.md §3), nic neopravuje."""
    dates = [n["date"] for n in p.nights]
    if len(set(dates)) != len(dates):
        p.warnings.append(_warn("duplicate_nights", "Soubor obsahuje stejnou noc víckrát."))
    bad = [n["date"] for n in p.nights if not 0 <= (n["usage_h"] or 0) <= 24 or (n["ahi"] or 0) > 150
           or (n["leak_p95"] or 0) > 200]
    if bad:
        p.warnings.append(_warn("out_of_range", f"Hodnoty mimo rozsah u nocí: {', '.join(bad[:5])}"))


def parse(kind: str, data: bytes) -> PapParsed:
    src = KINDS.get(kind)
    if not src:
        raise ValueError(f"Nepodporovaný typ PAP importu: {kind}")
    if data[:4] == b"%PDF":
        return parse_report_pdf(data)
    p = parse_prismats(data) if src == "prismats" else parse_airview(data)
    p.nights.sort(key=lambda n: n["date"])
    validate(p)
    return p


def parse_report_pdf(data: bytes) -> PapParsed:
    """PDF report prismaCLOUD (S002): sken → OCR → souhrn terapie bez nočních dat (#31)."""
    from app.importers import ocr

    text = ocr.pdf_text(data, done=ocr.prisma_ready, max_pages=3)
    if not text or not ocr.prisma_ready(text):
        raise ValueError("PDF report bez čitelného textu: OCR nedostupné nebo nenašlo souhrn (zkuste CSV export).")
    r = ocr.parse_prisma(text)
    return PapParsed("prismacloud-pdf", r["identity"], r["device"], report_summary=r["summary"], period=r["period"],
                     warnings=[_warn("ocr_review", "Souhrn přečtený OCR ze skenu reportu: ověřte proti originálu."),
                               _warn("no_nightly_data", "Report obsahuje jen souhrn, noční data nejsou (pro grafy "
                                                        "importujte CSV z prismaTS).", "low")])
