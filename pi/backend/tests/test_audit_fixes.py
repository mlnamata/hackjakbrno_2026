"""Opravy z auditu: finalizace zpráv, AI + Provenance, adherence bez dat, prismaTS, MLLP."""

import socket
import threading
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app import store
from app.connectors import nis_a_hl7v2
from app.connectors.base import ClinicalReport
from app.domain.sleep import adherence, vzp_signal_code
from app.importers import pap
from app.main import app
from app.services import pap_import

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


class FakeClient:
    sent: list[dict] = []

    def transaction(self, resources):
        FakeClient.sent = resources

    def close(self):
        pass


@pytest.fixture
def fake_fhir(monkeypatch):
    monkeypatch.setattr("app.routers.reports.FhirClient", FakeClient)
    monkeypatch.setattr("app.routers.reports.datastore.invalidate", lambda: None)
    FakeClient.sent = []


def new_report(ai=False):
    rep = client.post("/api/v1/reports", headers=AUTH, json={"patient_id": "S001", "template": "psg-titrace"}).json()
    if ai:
        rep["sections"][0]["ai"] = True
        store.save_report(rep)
    return rep["id"]


def test_finalize_twice_is_409_and_header_is_attester(fake_fhir):
    rid = new_report()
    h = {**AUTH, "x-staff-user": "dr1", "x-staff-label": quote("MUDr. Jana Nováková")}
    assert client.post(f"/api/v1/reports/{rid}/finalize", headers=h, json={"signed_by": "podvrh"}).status_code == 200
    comp = FakeClient.sent[0]
    assert comp["attester"][0]["party"]["display"] == "MUDr. Jana Nováková"
    assert client.get(f"/api/v1/reports/{rid}", headers=AUTH).json()["signed_by"] == "MUDr. Jana Nováková"
    again = client.post(f"/api/v1/reports/{rid}/finalize", headers=h, json={})
    assert again.status_code == 409 and again.json()["detail"] == "already_final"


def test_finalize_ai_section_adds_provenance(fake_fhir):
    rid = new_report(ai=True)
    client.post(f"/api/v1/reports/{rid}/finalize", headers={**AUTH, "x-staff-user": "dr1"}, json={})
    prov = next(r for r in FakeClient.sent if r["resourceType"] == "Provenance")
    assert prov["id"] == f"{rid}-prov" and prov["target"] == [{"reference": f"Composition/{rid}"}]
    assert prov["meta"]["security"][0]["code"] == "AIAST"
    assert prov["agent"][0]["who"]["display"] == "dr1"
    assert FakeClient.sent[0]["meta"]["security"][0]["code"] == "AIAST"


def test_finalize_without_ai_has_no_provenance(fake_fhir):
    rid = new_report()
    client.post(f"/api/v1/reports/{rid}/finalize", headers=AUTH, json={})
    assert all(r["resourceType"] != "Provenance" for r in FakeClient.sent)


def test_ai_document_requires_doctor():
    body = {"title": "Přepis", "date": "2026-11-27", "text": "text", "ai": True}
    url = "/api/v1/patients/S001/documents"
    assert client.post(url, headers={**AUTH, "x-staff-role": "nurse"}, json=body).status_code == 403
    ok = client.post(url, headers={**AUTH, "x-staff-role": "doctor", "x-staff-user": "dr1"}, json=body)
    assert ok.status_code == 200
    assert client.get(url, headers=AUTH).json()[0]["signed_by"] == "dr1"
    assert client.post(url, headers={**AUTH, "x-staff-role": "nurse"}, json={**body, "ai": False}).status_code == 200


def test_adherence_insufficient_is_undetermined():
    a = adherence([5.0] * 10, [True] * 5 + [False] * 5)
    assert a.category == "insufficient" and a.compliant is None
    assert vzp_signal_code(True, a.compliant)[0] == "nelze určit"
    assert vzp_signal_code(None, True)[0] == "nelze určit"
    assert vzp_signal_code(False, None)[0] == "99977"
    assert vzp_signal_code(True, True)[0] == "99979" and vzp_signal_code(True, False)[0] == "99978"


def test_adherence_boundaries():
    good = adherence([5.0] * 7 + [0.0] * 3)  # přesně 70 %
    assert good.category == "good" and good.compliant is True
    risk = adherence([5.0] * 5 + [0.0] * 5)  # přesně 50 %
    assert risk.category == "risk" and risk.compliant is False


PRISMA = ("Pacient;Test\nPřístroj;prisma\n\nDatum;Doba užití [h:mm];AHI [1/h];Tlak medián [hPa];Tlak P90 [hPa]\n"
          "2026-11-01;6:30;1,0;7,0;8,0\n2026-11-02;;;7,5;8,5\n")


def test_prismats_missing_usage_and_hpa_note():
    p = pap.parse_prismats(PRISMA.encode())
    assert p.nights[0]["usage_h"] == 6.5 and p.nights[1]["usage_h"] is None
    assert p.nights[0]["pressure_median_hpa"] == 7.0
    assert any(w["code"] == "usage_missing" for w in p.warnings)
    obs = pap_import.fhir_resources(
        {"patient_id": "S001", "kind": "prismacloud", "nights": p.nights,
         "period": {"from": "2026-11-01", "to": "2026-11-02"},
         "pap_summary": pap_import.summary(p.nights, None, __import__("datetime").date(2026, 11, 3)),
         "source": {"filename": "x.csv"}}, "dr")
    assert "7.0 hPa" in obs[0]["note"][0]["text"] and "1,01972" in obs[0]["note"][0]["text"]


def _mllp_server(reply: bytes):
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(1)
    got = []

    def run():
        conn, _ = srv.accept()
        buf = b""
        while b"\x1c" not in buf:
            buf += conn.recv(4096)
        got.append(buf)
        conn.sendall(reply)
        conn.close()
        srv.close()

    threading.Thread(target=run, daemon=True).start()
    return srv.getsockname()[1], got


def _report():
    return ClinicalReport(report_id="R1", patient_id="S001", patient_display="S001", title="T", authored="now",
                          author="a", sections=[], observations=[], text_mono="x")


def test_mllp_send_ack(monkeypatch):
    port, got = _mllp_server(b"\x0bMSH|^~\\&|NIS|X\rMSA|AA|R1\r\x1c\r")
    monkeypatch.setenv("NIS_A_MLLP_HOST", "127.0.0.1")
    monkeypatch.setenv("NIS_A_MLLP_PORT", str(port))
    from app.config import get_settings
    get_settings.cache_clear()
    try:
        d = nis_a_hl7v2.NisAHl7v2Connector().send_report(_report())
    finally:
        monkeypatch.delenv("NIS_A_MLLP_HOST")
        monkeypatch.delenv("NIS_A_MLLP_PORT")
        get_settings.cache_clear()
    assert d.status == "delivered" and got[0].startswith(b"\x0bMSH") and got[0].endswith(b"\x1c\r")


def test_mllp_rejected_or_down_falls_back_to_outbox(monkeypatch):
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()  # nikdo neposlouchá
    monkeypatch.setenv("NIS_A_MLLP_HOST", "127.0.0.1")
    monkeypatch.setenv("NIS_A_MLLP_PORT", str(port))
    from app.config import get_settings
    get_settings.cache_clear()
    try:
        d = nis_a_hl7v2.NisAHl7v2Connector().send_report(_report())
    finally:
        monkeypatch.delenv("NIS_A_MLLP_HOST")
        monkeypatch.delenv("NIS_A_MLLP_PORT")
        get_settings.cache_clear()
    assert d.status == "queued" and d.delivery_id
    assert store.list_deliveries("nis-a", 5)[0]["status"] == "queued"
