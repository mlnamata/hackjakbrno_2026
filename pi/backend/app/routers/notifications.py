"""Notifikace pacientům o nepoužívání přístroje (#28, docs/06 §5): varování non_use → Communication (FHIR) +
simulovaná SMS (doručenka nis="sms-sim"). V produkci SMS brána nemocnice a souhlas pacienta."""

from __future__ import annotations

from datetime import UTC, datetime, time

import httpx
from fastapi import APIRouter

from app import store
from app.fhir import alerts as fhir_alerts
from app.fhir.client import FhirClient, FhirError
from app.services import datastore
from app.services.patient_view import PatientView

router = APIRouter(tags=["notifications"])
SMS = "sms-sim"
TEXT = ("SomnoFlow: přístroj jste {n} noci po sobě používal(a) méně než 4 hodiny. Máte-li potíže s maskou "
        "nebo tlakem, ozvěte se prosím spánkové ambulanci.")


@router.post("/notifications/dispatch")
def dispatch() -> dict:
    """Pošle SMS všem s varováním non_use; každému nejvýš jednou za den (idempotentní, lze pouštět cronem)."""
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    when = datetime.combine(today, time(9, 0), tzinfo=UTC)
    sent_today = {d["patient_id"] for d in store.list_deliveries(SMS, 500) if d["created_at"][:10] == _now_day()}
    out, resources = [], []
    for pid, res in sorted(data.items()):
        alert = next((a for a in PatientView(res, today).alerts() if a["code"] == "non_use"), None)
        if not alert or pid in sent_today:
            continue
        text = TEXT.format(n=len(alert["evidence"].get("nights", {})) or 3)
        com = fhir_alerts.notification(pid, text, when, medium="sms", about=f"Flag/{alert['id']}")
        resources.append(com)
        store.add_delivery(SMS, pid, "text/plain", f"SMS → {alert['patient_display']}: {text}", "delivered")
        out.append({"patient_id": pid, "patient_display": alert["patient_display"], "communication_id": com["id"],
                    "text": text})
    stored = "none"
    if resources:
        client = FhirClient()
        try:
            client.transaction(resources)
            datastore.invalidate()
            stored = "fhir"
        except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox, SMS už odešla
            store.add_outbox("fhir-transaction", resources, error=str(e)[:500])
            stored = "outbox"
        finally:
            client.close()
    return {"sent": len(out), "stored": stored, "skipped_already_today": sorted(sent_today), "notifications": out}


def _now_day() -> str:
    return datetime.now(UTC).date().isoformat()


@router.get("/sim/sms-sim/inbox")
def sms_inbox(limit: int = 50) -> list[dict]:
    return store.list_deliveries(SMS, limit)
