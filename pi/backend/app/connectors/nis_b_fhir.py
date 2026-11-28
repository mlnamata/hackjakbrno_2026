"""NIS-B: simulovaný budoucí NIS s nativním HL7 FHIR R4. Posílá transaction Bundle
(Composition + DocumentReference + Observation). Bez NIS_B_FHIR_URL ukládá do simulované schránky.
"""

from __future__ import annotations

import base64
import html
import json
from datetime import date, timedelta

import httpx

from app import store
from app.config import get_settings
from app.connectors import nis_directory
from app.connectors.base import ClinicalReport, Delivery, NisAppointment, PatientDemographics, ScheduledItem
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

    def fetch_schedule(self, rc: str, today: date) -> tuple[list[ScheduledItem], str]:
        """Rozvrh pacienta na jiných odděleních: FHIR search Appointment (simulovaný budoucí NIS)."""
        lo, hi = (today - timedelta(days=30)).isoformat(), (today + timedelta(days=90)).isoformat()
        query = f"GET Appointment?patient.identifier={c.RCIS}|{rc}&date=ge{lo}&date=le{hi}"
        rows = nis_directory.schedule_for(rc, today.isoformat())
        bundle = {"resourceType": "Bundle", "type": "searchset", "total": len(rows), "entry": [
            {"resource": {"resourceType": "Appointment", "status": "booked", "start": r["start"], "end": r["end"],
                          "serviceType": [{"text": r["title"]}], "description": r["department"]}} for r in rows]}
        items = [ScheduledItem(r["start"], r["end"], r["department"], r["title"], r["category"], self.id) for r in rows]
        return items, f"→ {query}\n\n← {json.dumps(bundle, ensure_ascii=False, indent=1)[:1500]}"

    def fetch_patient(self, rc: str) -> PatientDemographics | None:
        """Příjem pacienta podle RČ: FHIR `Patient?identifier=…/rcis|RČ`. Bez NIS_B_FHIR_URL odpovídá simulátor."""
        query = f"Patient?identifier={c.RCIS}|{rc}"
        url = get_settings().nis_b_fhir_url
        if url:
            try:
                r = httpx.get(f"{url.rstrip('/')}/{query}", headers={"Accept": "application/fhir+json"}, timeout=15)
                r.raise_for_status()
                bundle = r.json()
            except (httpx.HTTPError, ValueError):
                return None
        else:
            p = nis_directory.lookup(rc)
            entry = [] if not p else [{"resource": {
                "resourceType": "Patient", "id": f"nis-{rc[-4:]}",
                "identifier": [{"system": c.RCIS, "value": p["rc"]},
                               {"system": f"{c.BASE}/sid/insurer", "value": p["insurer"]}],
                "name": [{"family": p["family"], "given": [p["given"]]}],
                "gender": p["sex"], "birthDate": p["birth_date"],
            }}]
            bundle = {"resourceType": "Bundle", "type": "searchset", "total": len(entry), "entry": entry}
        entries = bundle.get("entry") or []
        if not entries:
            return None
        res = entries[0]["resource"]
        name = (res.get("name") or [{}])[0]
        insurer = next((i["value"] for i in res.get("identifier", [])
                        if i.get("system", "").endswith("/insurer")), None)
        exchange = f"→ GET {query}\n\n← {json.dumps(bundle, ensure_ascii=False, indent=2)}"
        return PatientDemographics(rc=rc, family=name.get("family", ""), given=" ".join(name.get("given", [])),
                                   birth_date=res.get("birthDate", ""), sex=res.get("gender", "unknown"),
                                   insurer=insurer, source=self.id, exchange=exchange)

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

    def send_appointment(self, appt: NisAppointment) -> Delivery:
        """Termín do NIS jako FHIR `Appointment` (podmíněný PUT podle našeho identifikátoru). Bez URL simulátor."""
        res = build_appointment(appt)
        payload = json.dumps(res, ensure_ascii=False, indent=2)
        url, status = get_settings().nis_b_fhir_url, "delivered"
        if url:
            try:
                r = httpx.put(f"{url.rstrip('/')}/Appointment?identifier={APPT_ID}|{appt.placer_id}", json=res,
                              headers={"Content-Type": "application/fhir+json"}, timeout=15)
                status = "delivered" if r.status_code < 300 else "failed"
            except httpx.HTTPError:
                status = "failed"
        did = store.add_delivery(self.id, appt.patient_id, "application/fhir+json", payload, status)
        return Delivery(nis=self.id, status=status, content_type="application/fhir+json",
                        payload_preview=payload[:1500], delivery_id=did)

    def parse_appointment(self, payload: str) -> NisAppointment:
        return parse_appointment(payload)


# --- Termíny kalendáře (#72): FHIR R4 Appointment ------------------------------------------------------------------
APPT_ID = f"{c.BASE}/sid/appointment"  # ID termínu v ClinicFlow (placer)


def build_appointment(appt: NisAppointment) -> dict:
    from app.fhir.appointment import SERVICE_SYSTEM, instant

    return {
        "resourceType": "Appointment",
        "identifier": [{"system": APPT_ID, "value": appt.placer_id or ""}],
        "status": "cancelled" if appt.status == "cancelled" else "booked",
        "serviceType": [{"coding": [{"system": SERVICE_SYSTEM, "code": appt.kind}], "text": appt.title}],
        "start": instant(appt.start), "end": instant(appt.end),
        "participant": [
            {"actor": {"identifier": {"system": c.RCIS, "value": appt.rc}}, "status": "accepted"},
            {"actor": {"display": appt.resource or "Spánkové centrum"}, "status": "accepted"},
        ],
    }


def parse_appointment(payload: str) -> NisAppointment:
    """FHIR `Appointment` z NIS → neutrální termín. Čas se bere jako místní (prvních 16 znaků instantu)."""
    try:
        res = json.loads(payload)
    except ValueError as e:
        raise ValueError("tělo není JSON") from e
    if not isinstance(res, dict) or res.get("resourceType") != "Appointment":
        raise ValueError("očekáván FHIR Appointment")
    if not res.get("start") or not res.get("end"):
        raise ValueError("Appointment musí mít start a end")
    rc = next((p["actor"]["identifier"]["value"] for p in res.get("participant", [])
               if (p.get("actor") or {}).get("identifier", {}).get("system") == c.RCIS), "")
    if not rc:
        raise ValueError("Appointment nemá účastníka s rodným číslem (RCIS)")
    st = (res.get("serviceType") or [{}])[0]
    code = ((st.get("coding") or [{}])[0]).get("code") or ""
    title = st.get("text") or res.get("description") or code
    resource = next((p["actor"]["display"] for p in res.get("participant", [])
                     if (p.get("actor") or {}).get("display")), None)
    placer = next((i["value"] for i in res.get("identifier", []) if i.get("system") == APPT_ID), None)
    cancelled = res.get("status") in ("cancelled", "noshow", "entered-in-error")
    return NisAppointment(rc=rc.replace("/", ""), start=res["start"][:16], end=res["end"][:16],
                          status="cancelled" if cancelled else "booked", kind=code, title=title, resource=resource,
                          placer_id=placer or None, filler_id=res.get("id"),
                          event="cancelled" if cancelled else "changed")
