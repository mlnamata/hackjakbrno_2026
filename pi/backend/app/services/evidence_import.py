"""Import evidence (REDCap, Excel) se sjednocením přes MPI (#29, docs/05 §6, docs/06 §4).

Náhled: každý řádek → MPI (RČ / jméno + datum narození / ruční) → porovnání hodnot se záznamem ve FHIR.
Potvrzení: k existujícímu Patient se přidá identifikátor zdroje (jeden pacient, víc zdrojů), konflikty hodnot se
zapíšou jako DetectedIssue (data_mismatch) a Provenance. Hodnoty ve FHIR se nepřepisují (lékař rozhodne).
Nespárované řádky zůstanou k ručnímu přiřazení, nic se nehádá.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime

from app import store
from app.domain import mpi
from app.fhir import alerts as fhir_alerts
from app.fhir import codes as c
from app.importers import evidence
from app.services import datastore
from app.services.patient_view import PatientView

SID = {"redcap": f"{c.BASE}/sid/redcap-record", "excel": f"{c.BASE}/sid/excel-row"}
# klíč → (popis, jednotka, tolerance) pro porovnání se záznamem
COMPARE = {"height_cm": ("výška", "cm", 0.5), "weight_kg": ("váha", "kg", 0.5), "neck_cm": ("obvod krku", "cm", 0.5),
           "ess_total": ("ESS", "b.", 0), "ahi": ("AHI", "/h", 0.1)}


def initials(name: str | None, rc: str | None) -> str:
    """V náhledu jen iniciály a rok narození (jméno se v UI nezobrazuje, AGENTS.md §3)."""
    ini = " ".join(f"{w[0].upper()}." for w in (name or "").split() if w[:1].isalpha()) or "?"
    bd = mpi.rc_birth_date(rc)
    return f"{ini} ({bd.year})" if bd else ini


def recorded_values(v: PatientView) -> dict[str, list[float]]:
    """Všechny zaznamenané hodnoty veličiny (ne jen poslední): zdroj často nese vstupní hodnotu (např. ESS)."""
    codes = {"8302-2": "height_cm", "29463-7": "weight_kg", "neck-circ": "neck_cm"}
    out: dict[str, list[float]] = {k: [] for k in COMPARE}
    for o in v.r.get("Observation", []):
        code = o["code"]["coding"][0]["code"]
        if code in codes and "valueQuantity" in o:
            out[codes[code]].append(o["valueQuantity"]["value"])
        elif code == "ahi" and "valueQuantity" in o:
            out["ahi"].append(o["valueQuantity"]["value"])
    out["ess_total"] = [o["valueInteger"] for o in v.ess]
    return out


def create_preview(kind: str, filename: str, data: bytes, identities: dict[str, mpi.Identity]) -> dict:
    records = evidence.parse(kind, data)
    if not records:
        raise ValueError("Soubor neobsahuje žádné záznamy")
    snap = datastore.snapshot()
    today = datastore.demo_today(snap)
    out, warnings = [], []
    for r in records:
        m = mpi.match(mpi.Identity(rc=r.rc, name=r.name, birth_date=r.birth_date), identities)
        conflicts = list(m.conflicts)
        if m.patient_id and m.patient_id in snap:
            rec = recorded_values(PatientView(snap[m.patient_id], today))
            for k, (label, unit, tol) in COMPARE.items():
                new, olds = r.values.get(k), rec.get(k) or []
                if new is not None and olds and all(abs(new - old) > tol for old in olds):
                    shown = ", ".join(f"{o:g}" for o in sorted(set(olds)))
                    conflicts.append(f"{label}: {kind} {new:g} {unit} ≠ záznam {shown} {unit}")
        for x in conflicts:
            who = m.patient_id or r.source_id
            warnings.append({"code": "data_mismatch", "severity": "medium", "text": f"{who}: {x}"})
        if not m.patient_id:
            warnings.append({"code": "needs_manual_match", "severity": "medium",
                             "text": f"Řádek {r.row} ({initials(r.name, r.rc)}): bez shody, přiřaďte ručně"})
        out.append({"row": r.row, "source_id": r.source_id, "display": initials(r.name, r.rc),
                    "rc_status": mpi.rc_status(r.rc) if r.rc else None, "patient_id": m.patient_id,
                    "match": {"method": m.method, "confidence": m.confidence, "candidates": m.candidates},
                    "values": r.values, "conflicts": conflicts, "note": r.note})
    method_cs = {"rc": "RČ", "name_dob": "jméno + datum narození", "manual": "ručně", "none": "bez shody"}
    table = {"key": "sjednoceni", "title": "Sjednocení pacientů (MPI)",
             "columns": ["Řádek", "Zdroj", "Párování", "Jistota", "Pacient", "Konflikty"],
             "rows": [[x["row"], x["display"], method_cs[x["match"]["method"]], x["match"]["confidence"],
                       x["patient_id"] or "—", "; ".join(x["conflicts"]) or "—"] for x in out]}
    matched = [x for x in out if x["patient_id"]]
    preview = {"id": f"imp-{datetime.now(UTC).strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(2)}", "kind": kind,
               "status": "needs_review", "patient_id": None, "study_type": "evidence", "recording_date": None,
               "match": {"method": "per_record", "confidence": None, "candidates": []},
               "records": out, "tables": [table],
               "values": {"records": len(out), "matched": len(matched), "manual": len(out) - len(matched),
                          "conflicts": sum(len(x["conflicts"]) for x in out)},
               "warnings": warnings, "source": {"filename": filename, "extraction": "parser"}}
    store.save_import(preview["id"], kind, "needs_review", preview)
    return preview


def fhir_resources(p: dict, confirmed_by: str) -> list[dict]:
    snap = datastore.snapshot()
    today = datastore.demo_today(snap)
    now = datetime.now(UTC).isoformat(timespec="seconds")
    res: list[dict] = []
    for x in p["records"]:
        pid = x["patient_id"]
        if not pid or pid not in snap:
            continue  # ruční párování: bez přiřazení nic nezapisujeme
        patient = dict(snap[pid]["Patient"][0])
        ident = {"system": SID[p["kind"]], "value": x["source_id"]}
        ids = [i for i in patient.get("identifier", []) if i != ident]
        patient["identifier"] = [*ids, ident]
        res.append(patient)
        if x["conflicts"]:
            res.append(fhir_alerts.detected_issue(pid, "Nesoulad mezi zdrojem a záznamem: " + "; ".join(x["conflicts"]),
                                                  implicated=[f"Patient/{pid}"], evidence={"source": p["kind"],
                                                  "row": x["row"], "values": x["values"]}, day=today))
    targets = [{"reference": f"{r['resourceType']}/{r['id']}"} for r in res]
    if targets:
        res.append({"resourceType": "Provenance", "id": f"{p['id']}-prov", "target": targets, "recorded": now,
                    "agent": [{"type": {"text": "import"}, "who": {"display": f"ClinicFlow import ({p['kind']})"}},
                              {"type": {"text": "verifier"}, "who": {"display": confirmed_by}}],
                    "entity": [{"role": "source", "what": {"display": p["source"]["filename"]}}]})
    return res
