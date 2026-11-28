"""Importy (docs/04 §5.5): soubor → náhled (ImportPreview) → potvrzení lékařem → FHIR + Provenance."""

from __future__ import annotations

import base64
import json
import secrets
from datetime import UTC, date, datetime

import httpx

from app import store
from app.domain import data_quality, mpi
from app.fhir import alerts as fhir_alerts
from app.fhir import codes as c
from app.fhir.client import FhirClient, FhirError
from app.importers import evidence, nox, pap
from app.services import datastore, evidence_import, pap_import

ABSENT = {"coding": [{"system": "http://terminology.hl7.org/CodeSystem/data-absent-reason", "code": "unknown"}],
          "text": "údaj chybí"}
METRICS = {  # klíč ve values → (lokální kód, název, jednotka UCUM)
    "ahi": ("ahi", "Apnoe-hypopnoe index (AHI)", "/h"),
    "odi": ("odi", "Oxygen desaturation index (ODI)", "/h"),
    "t90_pct": ("t90", "Čas se SpO2 < 90 % (T90)", "%"),
    "si_pct": ("si", "Snore index", "%"),
    "spo2_mean_pct": ("spo2-mean", "Průměrná SpO2", "%"),
    "spo2_min_pct": ("spo2-min", "Minimální SpO2", "%"),
    "tst_min": ("tst", "Celková doba spánku (TST)", "min"),
    "trt_min": ("trt", "Doba záznamu (TRT)", "min"),
    "sleep_efficiency_pct": ("sleep-efficiency", "Efektivita spánku", "%"),
    "sleep_latency_min": ("sleep-latency", "Spánková latence", "min"),
    "rem_latency_min": ("rem-latency", "REM latence", "min"),
}


def known_identities() -> dict[str, mpi.Identity]:
    out = {}
    for pid, res in datastore.snapshot().items():
        p = res["Patient"][0]
        rc = next((i["value"] for i in p.get("identifier", []) if i.get("system", "").endswith("/rcis")), None)
        n = (p.get("name") or [{}])[0]
        name = " ".join([n.get("family", "")] + n.get("given", [])).strip() or None
        bd = date.fromisoformat(p["birthDate"]) if p.get("birthDate") else None
        out[pid] = mpi.Identity(rc=rc, name=name, birth_date=bd)
    return out


def create_preview(kind: str, filename: str, data: bytes, patient_id: str | None = None) -> dict:
    if kind in evidence.KINDS:  # REDCap / Excel evidence, MPI po řádcích (#29)
        return evidence_import.create_preview(kind, filename, data, known_identities())
    if kind in pap.KINDS:  # noci PAP z cloudu (#26)
        return pap_import.create_preview(kind, filename, data, patient_id, known_identities())
    if kind != "nox":
        raise ValueError(f"Nepodporovaný typ importu: {kind}")
    parsed = nox.parse(filename, data)
    ident = parsed.identity
    m = mpi.match(
        mpi.Identity(
            rc=ident.get("rc"),
            name=ident.get("name"),
            birth_date=date.fromisoformat(ident["birth_date"]) if ident.get("birth_date") else None,
        ),
        known_identities(),
    )
    pid = patient_id or m.patient_id
    warnings = list(parsed.warnings) + [
        {"code": "identity_conflict", "severity": "medium", "text": x} for x in m.conflicts
    ]
    status = "needs_ocr" if parsed.extraction == "none" else "needs_review" if pid else "needs_patient"
    preview = {
        "id": f"imp-{datetime.now(UTC).strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(2)}",
        "kind": kind,
        "status": status,
        "patient_id": pid,
        "study_type": parsed.study_type,
        "recording_date": parsed.recording_date,
        "match": {
            "method": "manual" if patient_id else m.method,
            "confidence": 1.0 if patient_id else m.confidence,
            "candidates": m.candidates,
        },
        "tables": parsed.tables,
        "values": parsed.values,
        "conclusion": parsed.conclusion,
        "sheet": parsed.sheet,
        "warnings": warnings,
        "quality": data_quality.summary(warnings),  # V3 (#53)
        "source": {"filename": filename, "extraction": parsed.extraction},
    }
    store.save_import(preview["id"], kind, status, preview)
    return preview


def _obs(rid: str, pid: str, when: str, code: str, display: str, value, unit: str) -> dict:
    coding = [{"system": c.CS_SLEEP, "code": code, "display": display}]
    if code in c.LOINC_ALIAS:
        coding.append(c.coding(c.LOINC_ALIAS[code]))
    return {
        "resourceType": "Observation",
        "id": f"{rid}-{code}",
        "status": "final",
        "category": [{"coding": [{"system": c.OBS_CAT, "code": "procedure"}]}],
        "code": {"coding": coding, "text": display},
        "subject": {"reference": f"Patient/{pid}"},
        "effectiveDateTime": when,
        "valueQuantity": {"value": value, "unit": unit, "system": c.UCUM, "code": unit},
    }


def fhir_resources(p: dict, confirmed_by: str) -> list[dict]:
    pid, kind = p["patient_id"], p["study_type"]
    day = p.get("recording_date") or date.today().isoformat()
    rid = f"{pid}-{kind}-{day.replace('-', '')}"
    when = f"{day}T06:00:00+01:00"
    obs = [
        _obs(rid, pid, when, METRICS[k][0], METRICS[k][1], v, METRICS[k][2])
        for k, v in p["values"].items()
        if k in METRICS and v is not None
    ]
    for t in p["tables"]:  # kompletní tabulky ze zprávy (zadání: tabulka, ne jen text)
        for n, row in enumerate(t["rows"], start=1):
            comps = [{"code": {"text": col}, "valueString": str(val)}
                     for col, val in zip(t["columns"][1:], row[1:], strict=False) if val is not None]
            # řádek bez hodnot: FHIR nedovolí prázdné component (IRIS odmítne celý import) → „údaj chybí“
            value = {"component": comps} if comps else {"dataAbsentReason": ABSENT}
            obs.append(
                {
                    "resourceType": "Observation",
                    "id": f"{rid}-{t['key'].replace('_', '-')}-{n}",
                    "status": "final",
                    "category": [{"coding": [{"system": c.OBS_CAT, "code": "procedure"}]}],
                    "code": {
                        "coding": [{"system": c.CS_SLEEP, "code": f"table-{t['key']}", "display": t["title"]}],
                        "text": f"{t['title']}: {row[0]}",
                    },
                    "subject": {"reference": f"Patient/{pid}"},
                    "effectiveDateTime": when,
                    **value,
                }
            )
    report = {
        "resourceType": "DiagnosticReport",
        "id": rid,
        "status": "final",
        "code": {
            "coding": [
                {"system": c.CS_SLEEP, "code": kind, "display": "Polygrafie" if kind == "pg" else "Polysomnografie"}
            ],
            "text": "Limitovaná polygrafie" if kind == "pg" else "Polysomnografie (titrace)",
        },
        "subject": {"reference": f"Patient/{pid}"},
        "effectiveDateTime": when,
        "issued": datetime.now(UTC).isoformat(timespec="seconds"),
        "result": [{"reference": f"Observation/{o['id']}"} for o in obs],
        **({"conclusion": p["conclusion"]} if p.get("conclusion") else {}),  # IRIS odmítne null (EmptyValue)
    }
    if p.get("sheet"):  # celý export přístroje k výsledkovému listu (#93), jako příloha výsledku ve FHIR
        report["presentedForm"] = [{"contentType": "application/json", "language": "cs",
                                    "title": "Výsledkový list (strukturovaný export přístroje)",
                                    "data": base64.b64encode(json.dumps(p["sheet"], ensure_ascii=False)
                                                             .encode()).decode()}]
    prov = {
        "resourceType": "Provenance",
        "id": f"{rid}-prov",
        "target": [{"reference": f"DiagnosticReport/{rid}"}] + [{"reference": f"Observation/{o['id']}"} for o in obs],
        "recorded": datetime.now(UTC).isoformat(timespec="seconds"),
        "agent": [
            {"type": {"text": "import"}, "who": {"display": f"ClinicFlow import ({p['source']['extraction']})"}},
            {"type": {"text": "verifier"}, "who": {"display": confirmed_by}},
        ],
        "entity": [{"role": "source", "what": {"display": p["source"]["filename"]}}],
    }
    dq = [w for w in p.get("warnings", []) if w["code"] in data_quality.CODES and w["severity"] in ("medium", "high")]
    if dq:  # V3 (#53): nesoulady a artefakty zůstanou ve FHIR viditelné u vyšetření, nic se neopravuje
        worst = "high" if any(w["severity"] == "high" for w in dq) else "medium"
        report_ref = f"DiagnosticReport/{rid}"
        issue = fhir_alerts.detected_issue(pid, " ".join(w["text"] for w in dq), worst, implicated=[report_ref],
                                           evidence={"codes": [w["code"] for w in dq]}, issue_id=f"{rid}-dq")
        prov["target"].append({"reference": f"DetectedIssue/{issue['id']}"})
        return [*obs, report, issue, prov]
    return [*obs, report, prov]


def confirm(import_id: str, confirmed_by: str = "lékař (demo)", patient_id: str | None = None) -> dict:
    p = store.get_import(import_id)
    if p is None:
        raise KeyError(import_id)
    if patient_id:
        p["patient_id"] = patient_id
    if not p["patient_id"] and p["kind"] not in evidence.KINDS:
        raise ValueError("Import nemá přiřazeného pacienta (MPI: ruční potvrzení).")
    if p["status"] == "needs_ocr":
        raise ValueError("Sken bez textu nelze potvrdit, nejdřív OCR/AI extrakce.")
    build = (pap_import.fhir_resources if p["kind"] in pap.KINDS else
             evidence_import.fhir_resources if p["kind"] in evidence.KINDS else fhir_resources)
    resources = build(p, confirmed_by)
    if not resources:
        raise ValueError("Žádný spárovaný záznam k zápisu (nejdřív ruční párování).")
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction(resources)
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:
        store.add_outbox("fhir-transaction", resources, error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    p["status"] = "imported"
    store.save_import(import_id, p["kind"], "imported", p)
    return {
        "status": "imported",
        "stored": stored,
        "fhir_ids": [f"{r['resourceType']}/{r['id']}" for r in resources],
        "provenance_id": resources[-1]["id"],
    }
