"""Telemetrická kontrola 25268 „na klik“ (vylepšení A1, docs/05 §4.9, #44).

Kandidát: PAP, data z cloudu za ≥ 14 z posledních 30 nocí, bez výkonu 25268 v aktuálním období.
⚠️ Podmínky vykázání (frekvence, odbornost, obsah záznamu) NEJSOU ověřené (MVDr. Pavlacká / sazebník): API je
vrací jako „návrh“ a období je konfigurovatelné (TELEMETRY_PERIOD_DAYS). Záznam vzniká jen po potvrzení lékařem.
"""

from __future__ import annotations

import html
from datetime import UTC, date, datetime, timedelta

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app import store
from app.config import get_settings
from app.fhir import codes as c
from app.fhir.client import FhirClient, FhirError
from app.services import datastore
from app.services.patient_view import PatientView

router = APIRouter(prefix="/telemetry", tags=["telemetry"])
CS_VYKON = f"{c.BASE}/CodeSystem/vzp-vykon"
CODE = {"system": CS_VYKON, "code": "25268", "display": "Telemetrická kontrola léčby PAP"}
MIN_NIGHTS = 14
NOTE = "návrh: podmínky vykázání 25268 ověřit (docs/05 §4.9)"


def _last_25268(res: dict) -> str | None:
    days = [p.get("performedDateTime", "")[:10] for p in res.get("Procedure", [])
            if any(x.get("code") == "25268" for x in p.get("code", {}).get("coding", []))]
    return max(days) if days else None


def candidate(v: PatientView, period_days: int) -> dict | None:
    if not v.issued:
        return None
    since = v.today - timedelta(days=30)
    nights = [n for n in v.nights if since.isoformat() <= n["effectiveDateTime"][:10] < v.today.isoformat()]
    last = _last_25268(v.r)
    if len(nights) < MIN_NIGHTS or (last and date.fromisoformat(last) > v.today - timedelta(days=period_days)):
        return None
    s = v.pap_summary(30)
    return {"patient_id": v.id, "patient_display": v.display, "last_data": v.nights[-1]["effectiveDateTime"][:10],
            "nights": len(nights), "last_25268": last, "status": "proposal", "note": NOTE,
            "summary": {k: s[k] for k in ("pct_ge4h", "category", "avg_usage_h_used", "ahi_mean", "leak_p95_l_min",
                                          "pressure_median_cmh2o", "vzp_code")},
            "alerts": [a["code"] for a in v.alerts()]}


@router.get("/eligible")
def eligible() -> list[dict]:
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    period = get_settings().telemetry_period_days
    out = [candidate(PatientView(res, today), period) for _, res in sorted(data.items())]
    return [x for x in out if x]


class RecordIn(BaseModel):
    note: str | None = None
    signed_by: str = "lékař (demo)"


@router.post("/{patient_id}/record")
def record(patient_id: str, body: RecordIn) -> dict:
    data = datastore.snapshot()
    if patient_id not in data:
        raise HTTPException(404, "patient_not_found")
    v = PatientView(data[patient_id], datastore.demo_today(data))
    cand = candidate(v, get_settings().telemetry_period_days)
    if not cand:
        raise HTTPException(409, "not_eligible")  # málo dat z cloudu nebo už vykázáno v období
    now = datetime.now(UTC)
    day = v.today.strftime("%Y%m%d")
    s = cand["summary"]
    text = (f"Telemetrická kontrola PAP za 30 dní: použito {cand['nights']} nocí s daty, {s['pct_ge4h']} % nocí ≥ 4 h "
            f"({s['category']}), průměrné užití {s['avg_usage_h_used']} h, reziduální AHI {s['ahi_mean']}/h, "
            f"únik P95 {s['leak_p95_l_min']} l/min, tlak medián {s['pressure_median_cmh2o']} cm H2O. "
            f"Varování: {', '.join(cand['alerts']) or 'žádná'}. {body.note or ''}".strip())
    proc = {"resourceType": "Procedure", "id": f"{patient_id}-tele25268-{day}", "status": "completed",
            "code": {"coding": [CODE], "text": CODE["display"]}, "subject": {"reference": f"Patient/{patient_id}"},
            "performedDateTime": now.isoformat(timespec="seconds"), "note": [{"text": NOTE}]}
    comp = {"resourceType": "Composition", "id": f"{patient_id}-tele-{day}", "status": "final",
            "type": {"text": "Záznam telemetrické kontroly"}, "subject": {"reference": f"Patient/{patient_id}"},
            "date": now.isoformat(timespec="seconds"), "author": [{"display": body.signed_by}],
            "title": "Telemetrická kontrola PAP (výkon 25268)",
            "section": [{"title": "Souhrn", "text": {"status": "generated",
                                                    "div": f'<div xmlns="http://www.w3.org/1999/xhtml"><p>{html.escape(text)}</p></div>'},
                         "entry": [{"reference": f"Procedure/{proc['id']}"}]}]}
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction([proc, comp])
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:
        store.add_outbox("fhir-transaction", [proc, comp], error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    return {"status": "recorded", "stored": stored, "procedure_id": f"Procedure/{proc['id']}",
            "composition_id": f"Composition/{comp['id']}", "text": text, "note": NOTE}
