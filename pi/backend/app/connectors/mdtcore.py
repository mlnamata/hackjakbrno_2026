"""Most do MDTcore (Rakhaton2026, onkologické konzilium), docs/07 §3, #18.

ClinicFlow pošle do FHIR serveru MDTcore souhrn spánku jako komorbiditu: Condition G47.3, Observation AHI / ESS /
adherence PAP, Device (PAP) a Provenance. Rozhraní je jen FHIR R4 (transaction PUT), žádný sdílený kód.
- MDTCORE_FHIR_URL prázdné → simulátor (doručenka v SQLite, schránka GET /sim/mdtcore/inbox)
- párování pacientů: MDTCORE_PATIENT_MAP „S001:P03,…“ (v produkci RČ v Patient.identifier)
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

import httpx

from app import store
from app.config import get_settings
from app.connectors.base import Delivery
from app.fhir import codes as c
from app.services.patient_view import PatientView

ID = "mdtcore"
TAG = {"system": f"{c.BASE}/tag", "code": "somnoflow-sleep-summary"}


def patient_map() -> dict[str, str]:
    pairs = (p.split(":", 1) for p in get_settings().mdtcore_patient_map.split(",") if ":" in p)
    return {a.strip(): b.strip() for a, b in pairs}


def _obs(mid: str, key: str, code: tuple[str, str, str], value: dict, when: str) -> dict:
    coding = [c.coding(code)]
    if code[1] in c.LOINC_ALIAS:
        coding.append(c.coding(c.LOINC_ALIAS[code[1]]))
    return {"resourceType": "Observation", "id": f"{mid}-sleep-{key}", "meta": {"tag": [TAG]}, "status": "final",
            "category": [{"coding": [{"system": c.OBS_CAT, "code": "survey" if key == "ess" else "procedure"}]}],
            "code": {"coding": coding, "text": code[2]}, "subject": {"reference": f"Patient/{mid}"},
            "effectiveDateTime": when, **value}


def build_bundle(view: PatientView, mdt_pid: str) -> dict:
    row, d = view.row(), view.detail()
    now = datetime.now(UTC).isoformat(timespec="seconds")
    sev = {"mild": "lehká", "moderate": "střední", "severe": "těžká"}.get(row["severity"] or "", "tíže neuvedena")
    note = [f"AHI {row['ahi_diag']}/h" if row["ahi_diag"] is not None else "AHI: údaj chybí",
            f"PAP od {d['device']['issued']}, adherence {row['adherence_30d_pct']} % nocí ≥ 4 h"
            if row["on_pap"] and d["device"] else "bez PAP terapie"]
    res: list[dict] = [{
        "resourceType": "Condition", "id": f"{mdt_pid}-sleep-osa", "meta": {"tag": [TAG]},
        "clinicalStatus": {"coding": [{"system": "http://terminology.hl7.org/CodeSystem/condition-clinical",
                                       "code": "active"}]},
        "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/condition-category",
                                  "code": "problem-list-item"}], "text": "komorbidita"}],
        "code": {"coding": [{"system": c.ICD10, "code": "G47.3", "display": "Spánková apnoe"}],
                 "text": f"Obstrukční spánková apnoe, {sev}"},
        "subject": {"reference": f"Patient/{mdt_pid}"}, "note": [{"text": "; ".join(note)}]}]
    if row["ahi_diag"] is not None:
        res.append(_obs(mdt_pid, "ahi", (c.CS_SLEEP, "ahi", "Apnoe-hypopnoe index (AHI)"),
                        {"valueQuantity": {"value": row["ahi_diag"], "unit": "/h", "system": c.UCUM, "code": "/h"}},
                        now))
    if row["ess_last"] is not None:
        res.append(_obs(mdt_pid, "ess", c.ESS_TOTAL, {"valueInteger": row["ess_last"]}, now))
    if row["adherence_30d_pct"] is not None:
        res.append(_obs(mdt_pid, "pap-adherence", (c.CS_SLEEP, "pap-adherence-30d", "Adherence k PAP (30 dní)"),
                        {"valueQuantity": {"value": row["adherence_30d_pct"], "unit": "%", "system": c.UCUM,
                                           "code": "%"},
                         "interpretation": [{"text": row["adherence_category"]}]}, now))
    if d["device"]:
        res.append({"resourceType": "Device", "id": f"{mdt_pid}-sleep-pap", "meta": {"tag": [TAG]},
                    "status": "active", "manufacturer": d["device"]["manufacturer"],
                    "deviceName": [{"name": d["device"]["model"], "type": "model-name"}],
                    "type": {"text": f"PAP přístroj ({d['device']['mode']})"},
                    "patient": {"reference": f"Patient/{mdt_pid}"}})
    res.append({"resourceType": "Provenance", "id": f"{mdt_pid}-sleep-prov", "meta": {"tag": [TAG]},
                "target": [{"reference": f"{r['resourceType']}/{r['id']}"} for r in res], "recorded": now,
                "agent": [{"who": {"display": "ClinicFlow (spánkové centrum)"}}],
                "entity": [{"role": "source", "what": {"display": f"ClinicFlow pacient {view.id}"}}]})
    return {"resourceType": "Bundle", "type": "transaction",
            "entry": [{"fullUrl": f"{r['resourceType']}/{r['id']}", "resource": r,
                       "request": {"method": "PUT", "url": f"{r['resourceType']}/{r['id']}"}} for r in res]}


def send(view: PatientView, mdt_pid: str) -> Delivery:
    s = get_settings()
    bundle = build_bundle(view, mdt_pid)
    status = "delivered"
    if s.mdtcore_fhir_url:
        auth = (s.mdtcore_fhir_user, s.mdtcore_fhir_password) if s.mdtcore_fhir_user else None
        try:
            r = httpx.post(s.mdtcore_fhir_url.rstrip("/"), json=bundle, auth=auth, timeout=15,
                           headers={"Content-Type": "application/fhir+json", "Accept": "application/fhir+json"})
            status = "delivered" if r.status_code < 300 else "failed"
        except httpx.HTTPError:
            status = "failed"
    payload = json.dumps(bundle, ensure_ascii=False, indent=2)
    did = store.add_delivery(ID, view.id, "application/fhir+json", payload, status)
    return Delivery(nis=ID, status=status, content_type="application/fhir+json", payload_preview=payload[:1500],
                    delivery_id=did)
