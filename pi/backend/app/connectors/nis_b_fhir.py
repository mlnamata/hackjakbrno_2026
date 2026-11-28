"""NIS-B: simulovaný budoucí NIS s nativním HL7 FHIR R4. Posílá transaction Bundle
(Composition + DocumentReference + Observation). Bez NIS_B_FHIR_URL ukládá do simulované schránky.
"""

from __future__ import annotations

import base64
import html
import json

import httpx

from app import store
from app.config import get_settings
from app.connectors.base import ClinicalReport, Delivery
from app.fhir import codes as c


def _obs_value(o: dict) -> dict:
    val = o.get("value")
    if isinstance(val, int | float) and not isinstance(val, bool):
        unit = str(o.get("unit") or "").strip()
        if isinstance(val, int) and unit == "{score}":  # skóre (ESS) je celé číslo, ne veličina s jednotkou
            return {"valueInteger": val}
        qty: dict = {"value": val}
        if unit:
            qty.update({"unit": unit, "system": c.UCUM, "code": unit})
        return {"valueQuantity": qty}
    return {"valueString": str(val) if val is not None else "údaj chybí"}


def build_bundle(report: ClinicalReport) -> dict:
    pid = report.patient_id
    rid = report.report_id
    doc = {
        "resourceType": "DocumentReference",
        "id": f"{rid}-txt",
        "status": "current",
        "type": {"text": report.title},
        "subject": {"reference": f"Patient/{pid}"},
        "date": report.authored,
        "content": [{"attachment": {"contentType": "text/plain; charset=utf-8", "title": report.title,
                                    "data": base64.b64encode(report.text_mono.encode()).decode()}}],
    }
    comp = {
        "resourceType": "Composition",
        "id": rid,
        "status": "final",
        "type": {"text": report.title},
        "subject": {"reference": f"Patient/{pid}"},
        "date": report.authored,
        "author": [{"display": report.author}],
        "title": report.title,
        "section": [
            {
                "title": s["title"],
                "text": {
                    "status": "generated",
                    "div": f'<div xmlns="http://www.w3.org/1999/xhtml"><p>{html.escape(str(s["text"]))}</p></div>',
                },
            }
            for s in report.sections
        ],
    }
    obs = [
        {
            "resourceType": "Observation",
            "id": f"{rid}-obs{i + 1}",
            "status": "final",
            "code": {"coding": [{"system": c.CS_SLEEP, "code": o["code"], "display": o["display"]}]},
            "subject": {"reference": f"Patient/{pid}"},
            "effectiveDateTime": report.authored,  # Observation má mít effective[x]
            **_obs_value(o),
        }
        for i, o in enumerate(report.observations)
    ]
    resources = [comp, doc, *obs]
    return {
        "resourceType": "Bundle",
        "type": "transaction",
        "entry": [{"fullUrl": f"{c.BASE}/{r['resourceType']}/{r['id']}", "resource": r,
                   "request": {"method": "PUT", "url": f"{r['resourceType']}/{r['id']}"}} for r in resources],
    }


class NisBFhirConnector:
    id = "nis-b"
    name = "NIS-B (budoucí NIS, HL7 FHIR R4)"
    description = "Nový NIS: FHIR R4 transaction (Composition, DocumentReference, Observation)."

    def send_report(self, report: ClinicalReport) -> Delivery:
        bundle = build_bundle(report)
        payload = json.dumps(bundle, ensure_ascii=False, indent=2)
        url = get_settings().nis_b_fhir_url
        status = "delivered"
        if url:
            try:
                r = httpx.post(url, json=bundle, headers={"Content-Type": "application/fhir+json"}, timeout=15)
                status = "delivered" if r.status_code < 300 else "failed"
            except httpx.HTTPError:
                status = "failed"
        did = store.add_delivery(self.id, report.patient_id, "application/fhir+json", payload, status)
        return Delivery(nis=self.id, status=status, content_type="application/fhir+json",
                        payload_preview=payload[:1500], delivery_id=did)
