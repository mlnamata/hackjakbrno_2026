from fastapi.testclient import TestClient

from app.connectors.nis_a_hl7v2 import hl7_escape
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ANSWERS = {f"ess-{i}": 1 for i in range(1, 9)}


def test_health_is_public_and_reports_fhir_down():
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok" and r.json()["fhir"] == "down"


def test_protected_routes_require_token():
    assert client.get("/api/v1/connectors").status_code == 401
    assert client.get("/api/v1/connectors", headers=AUTH).status_code == 200


def test_kiosk_submit_falls_back_to_outbox_when_fhir_down():
    r = client.post("/api/v1/kiosk/sessions/demo/submit", headers=AUTH,
                    json={"answers": ANSWERS, "height_cm": 158, "weight_kg": 72})
    assert r.status_code == 200
    body = r.json()
    assert body["ess_total"] == 8 and body["bmi"] == 28.8 and body["stored"] == "outbox"
    assert any(i.startswith("QuestionnaireResponse/S900-ess-") for i in body["fhir_ids"])


def test_outbox_replay_sends_pending_and_parks_rejected():
    from app import store
    from app.fhir.client import FhirError
    from app.routers.health import replay_outbox

    ok = store.add_outbox("fhir-transaction", [{"resourceType": "Patient", "id": "S900"}])
    bad = store.add_outbox("fhir-transaction", [{"resourceType": "Patient", "id": "bad"}])

    class Fhir:
        def transaction(self, resources):
            if resources[0]["id"] == "bad":
                raise FhirError(400, "invalid")

    replay_outbox(Fhir())
    assert not {ok, bad} & {r["id"] for r in store.pending_outbox(1000)}


def test_same_second_submissions_get_distinct_ids():
    from datetime import UTC, datetime

    from app.fhir.resources import ts_id

    assert ts_id(datetime(2026, 11, 29, 10, 0, 0, 1000, UTC)) != ts_id(datetime(2026, 11, 29, 10, 0, 0, 2000, UTC))


def test_kiosk_rejects_incomplete():
    r = client.post("/api/v1/kiosk/sessions/demo/submit", headers=AUTH, json={"answers": {"ess-1": 1}})
    assert r.status_code == 422


def test_switch_nis_and_send_to_both():
    for nis, ctype in (("nis-a", "hl7"), ("nis-b", "fhir")):
        assert client.put("/api/v1/connectors/active", headers=AUTH, json={"nis": nis}).status_code == 200
        r = client.post("/api/v1/connectors/test-send", headers=AUTH)
        assert r.status_code == 200 and r.json()["nis"] == nis and ctype in r.json()["content_type"]
        inbox = client.get(f"/api/v1/sim/{nis}/inbox", headers=AUTH).json()
        assert inbox and inbox[0]["nis"] == nis
    hl7 = client.get("/api/v1/sim/nis-a/inbox", headers=AUTH).json()[0]["payload"]
    assert hl7.startswith("MSH|^~\\&|SOMNOFLOW") and "ORU^R01" in hl7 and "OBX|1|NM|ahi^AHI^L||38.8|/h" in hl7


def test_hl7_escape():
    assert hl7_escape("a|b^c~d\\e&f") == "a\\F\\b\\S\\c\\R\\d\\E\\e\\T\\f"
