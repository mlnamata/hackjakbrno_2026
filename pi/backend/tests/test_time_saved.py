"""#46: počítadlo roste po akcích v ClinicFlow (ESS z tabletu +5 min); syntetická historie se nepočítá."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.domain import time_saved
from app.main import app
from app.services import datastore

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_compute_split_is_20_minutes():
    assert time_saved.compute(list(time_saved.MINUTES))["minutes"] == 20


def test_synthetic_history_not_counted():
    r = client.get("/api/v1/analytics/time-saved", params={"period": "all"}, headers=AUTH).json()
    assert r["by_activity"]["questionnaire"] == 0 and "assumptions" in r


def test_tablet_ess_adds_5_minutes(monkeypatch):
    before = client.get("/api/v1/analytics/time-saved", headers=AUTH).json()["minutes"]
    snap = datastore.snapshot()
    qr = {"resourceType": "QuestionnaireResponse", "id": "S900-ess-x", "authored": datetime.now(UTC).isoformat(),
          "subject": {"reference": "Patient/S900"}}
    fake = {**snap, "S900": {"Patient": [{"resourceType": "Patient", "id": "S900"}], "QuestionnaireResponse": [qr]}}
    monkeypatch.setattr(datastore, "snapshot", lambda force=False: fake)
    after = client.get("/api/v1/analytics/time-saved", headers=AUTH).json()
    assert after["minutes"] == before + 5 and after["counts"]["questionnaire"] == 1
    assert client.get("/api/v1/analytics/overview", headers=AUTH).json()["minutes_saved_estimate"] >= 5
