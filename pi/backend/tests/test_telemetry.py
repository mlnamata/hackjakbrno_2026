"""#44: kandidáti na telemetrickou kontrolu 25268 a záznam po potvrzení (návrh, podmínky neověřeny)."""

from fastapi.testclient import TestClient

from app.main import app
from app.services import datastore

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_eligible_candidates():
    rows = client.get("/api/v1/telemetry/eligible", headers=AUTH).json()
    ids = {r["patient_id"] for r in rows}
    assert "S002" in ids and "S023" not in ids  # S023 bez PAP
    assert "S019" not in ids or next(r for r in rows if r["patient_id"] == "S019")["nights"] >= 14
    r = next(r for r in rows if r["patient_id"] == "S002")
    assert r["status"] == "proposal" and r["nights"] >= 14 and "ověřit" in r["note"]
    assert {"pct_ge4h", "ahi_mean", "vzp_code"} <= set(r["summary"])


def test_record_and_not_twice(monkeypatch):
    r = client.post("/api/v1/telemetry/S002/record", headers=AUTH, json={"note": "<b>bez potíží</b>"}).json()
    assert r["status"] == "recorded" and r["procedure_id"] == "Procedure/S002-tele25268-20261127"
    assert "<b>" in r["text"]  # v odpovědi text; do XHTML Composition jde escapovaně
    snap = datastore.snapshot()
    proc = {"resourceType": "Procedure", "id": "x", "code": {"coding": [{"code": "25268"}]},
            "performedDateTime": "2026-11-27T10:00:00+00:00", "subject": {"reference": "Patient/S002"}}
    fake = {**snap, "S002": {**snap["S002"], "Procedure": [proc]}}
    monkeypatch.setattr(datastore, "snapshot", lambda force=False: fake)
    assert "S002" not in {x["patient_id"] for x in client.get("/api/v1/telemetry/eligible", headers=AUTH).json()}
    assert client.post("/api/v1/telemetry/S002/record", headers=AUTH, json={}).status_code == 409
