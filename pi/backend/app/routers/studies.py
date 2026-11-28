"""Výsledky spánkových vyšetření (#93): seznam vyšetření pacienta a data pro výsledkový list ve formě FN Brno
(„Zpráva z polygrafického vyšetření“, „Zpráva z polysomnografie“).

Zdroj je FHIR: DiagnosticReport + jeho Observation (hodnoty i řádky tabulek). Byl-li výsledek importován ze
strukturovaného exportu přístroje, nese DiagnosticReport.presentedForm celý export (`sheet`) a list je úplný.
U starších výsledků bez exportu se list složí z hodnot a tabulek; co chybí, UI ukáže jako prázdné pole
(„údaj chybí“), nic se nedopočítává.
"""

from __future__ import annotations

import base64
import json

from fastapi import APIRouter, HTTPException

from app.services import datastore
from app.services.imports import METRICS
from app.services.patient_view import PatientView, code_of

router = APIRouter(tags=["studies"])
VALUE_KEY = {code: key for key, (code, _, _) in METRICS.items()}  # lokální kód Observation → klíč ve values


def _view(pid: str) -> PatientView:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    return PatientView(data[pid], datastore.demo_today(data))


def _num(v):
    try:
        f = float(str(v).replace(",", "."))
        return int(f) if f.is_integer() else f
    except (TypeError, ValueError):
        return v


def _sheet(rep: dict) -> dict | None:
    for f in rep.get("presentedForm", []):
        if f.get("contentType", "").startswith("application/json") and f.get("data"):
            try:
                return json.loads(base64.b64decode(f["data"]))
            except (ValueError, json.JSONDecodeError):
                return None
    return None


def _study(v: PatientView, rep: dict) -> dict:
    obs = {o["id"]: o for o in v.r.get("Observation", [])}
    values: dict = {}
    tables: dict[str, dict] = {}
    for ref in rep.get("result", []):
        o = obs.get(ref.get("reference", "").split("/", 1)[-1])
        if not o:
            continue
        code = code_of(o)
        if code in VALUE_KEY and "valueQuantity" in o:
            values[VALUE_KEY[code]] = o["valueQuantity"].get("value")
        elif code.startswith("table-"):
            key = code.removeprefix("table-")
            title = next((cd.get("display") for cd in o["code"].get("coding", []) if cd.get("display")), key)
            label = (o["code"].get("text") or "").split(": ", 1)[-1]
            comps = {(cp.get("code") or {}).get("text"): _num(cp.get("valueString", (cp.get("valueQuantity") or {})
                                                                  .get("value")))
                     for cp in o.get("component", [])}
            t = tables.setdefault(key, {"key": key, "title": title, "columns": [], "rows": []})
            for col in comps:
                if col not in t["columns"]:
                    t["columns"].append(col)
            t["rows"].append((label, comps))
    out_tables = [{"key": t["key"], "title": t["title"], "columns": ["", *t["columns"]],
                   "rows": [[label, *[c.get(col) for col in t["columns"]]] for label, c in t["rows"]]}
                  for t in tables.values()]
    kind = code_of(rep)
    return {"id": rep["id"], "kind": kind, "title": rep["code"].get("text") or kind.upper(),
            "date": (rep.get("effectiveDateTime") or "")[:10], "issued": rep.get("issued"),
            "conclusion": rep.get("conclusion"), "values": values, "tables": out_tables, "sheet": _sheet(rep),
            "fhir": f"DiagnosticReport/{rep['id']}"}


@router.get("/patients/{pid}/studies")
def studies(pid: str) -> list[dict]:
    v = _view(pid)
    return [{"id": r["id"], "kind": code_of(r), "title": r["code"].get("text") or code_of(r).upper(),
             "date": (r.get("effectiveDateTime") or "")[:10], "conclusion": r.get("conclusion"),
             "has_sheet": _sheet(r) is not None}
            for r in sorted(v.reports, key=lambda r: r.get("effectiveDateTime") or "", reverse=True)]


@router.get("/patients/{pid}/studies/{rid}")
def study(pid: str, rid: str) -> dict:
    v = _view(pid)
    rep = next((r for r in v.reports if r["id"] == rid), None)
    if rep is None:
        raise HTTPException(404, "study_not_found")
    d = v.detail()
    a = d.get("anthropometry") or {}
    patient = {"id": v.id, "display": v.display, "name": v.name, "rc": v.rc, "birth_date": v.p.get("birthDate"),
               "age": d.get("age"), "sex": v.p.get("gender"), "height_cm": a.get("height_cm"),
               "weight_kg": a.get("weight_kg"), "bmi": a.get("bmi"), "neck_cm": a.get("neck_cm"),
               "ess_last": d.get("ess_last")}
    return {**_study(v, rep), "patient": patient}
