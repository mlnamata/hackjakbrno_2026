"""Parsery evidence centra (docs/06 §4, #29): REDCap CSV export a Excel evidence (.xlsx).

Mapování sloupců je tady v kódu (ponytail: YAML až při druhém centru s jinými sloupci). Vzory: data/vzory/.
"""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field
from datetime import date, datetime

KINDS = ("redcap", "excel")
# REDCap pole → klíč hodnoty (datový slovník data/vzory/redcap_datovy_slovnik.csv)
REDCAP = {"vyska_cm": "height_cm", "vaha_kg": "weight_kg", "obvod_krku_cm": "neck_cm", "ess_total": "ess_total",
          "ahi": "ahi", "odi": "odi", "t90_pct": "t90_pct", "datum_studie": "study_date", "model": "device_model",
          "datum_vydeje": "device_issued"}
EXCEL = {"Výška": "height_cm", "Váha": "weight_kg", "ESS": "ess_total", "AHI": "ahi", "Datum PG": "study_date",
         "Přístroj": "device_model", "Výdej": "device_issued"}
DATES = {"study_date", "device_issued"}


@dataclass
class Record:
    row: int  # číslo řádku ve zdroji (1 = první záznam)
    source_id: str  # record_id v REDCap / řádek v Excelu
    rc: str | None
    name: str | None
    birth_date: date | None
    values: dict = field(default_factory=dict)
    note: str | None = None


def _date(v) -> str | None:
    if v in (None, ""):
        return None
    if isinstance(v, datetime | date):
        return v.strftime("%Y-%m-%d")
    return datetime.strptime(str(v).strip(), "%d.%m.%Y").date().isoformat()


def _value(key: str, v):
    if v in (None, ""):
        return None
    if key in DATES:
        return _date(v)
    if key == "device_model":
        return str(v).strip()
    n = float(str(v).replace(",", "."))
    return int(n) if key == "ess_total" else n


def parse_redcap(data: bytes) -> list[Record]:
    rows = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
    if not rows or "record_id" not in rows[0]:
        raise ValueError("Neplatný REDCap export: chybí sloupec record_id")
    out = []
    for i, r in enumerate(rows, start=1):
        if r.get("redcap_repeat_instrument"):  # opakované formuláře (kontroly) zatím jen základní záznam
            continue
        bd = _date(r.get("datum_narozeni"))
        name = f"{r.get('prijmeni', '')} {r.get('jmeno', '')}".strip()
        out.append(Record(i, r["record_id"], r.get("rc") or None, name, date.fromisoformat(bd) if bd else None,
                          {k: _value(k, r.get(col)) for col, k in REDCAP.items() if _value(k, r.get(col)) is not None}))
    return out


def parse_excel(data: bytes) -> list[Record]:
    import openpyxl  # jen pro Excel import

    ws = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True).worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    if not rows or "Příjmení a jméno" not in rows[0]:
        raise ValueError("Neplatná Excel evidence: chybí sloupec „Příjmení a jméno“")
    head = [str(h).strip() if h else "" for h in rows[0]]
    out = []
    for i, r in enumerate(rows[1:], start=1):
        cells = dict(zip(head, r, strict=False))
        if not any(cells.values()):
            continue
        out.append(Record(i, f"row-{i + 1}", str(cells.get("RČ") or "").strip() or None,
                          str(cells.get("Příjmení a jméno") or "").strip() or None, None,
                          {k: _value(k, cells.get(col)) for col, k in EXCEL.items()
                           if _value(k, cells.get(col)) is not None},
                          str(cells.get("Poznámka")) if cells.get("Poznámka") else None))
    return out


def parse(kind: str, data: bytes) -> list[Record]:
    if kind == "redcap":
        return parse_redcap(data)
    if kind == "excel":
        return parse_excel(data)
    raise ValueError(f"Nepodporovaný typ importu evidence: {kind}")
