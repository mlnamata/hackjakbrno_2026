"""Digitální noční protokol technika (#51): validace, uložení, FHIR, vazba na zprávu z titrace."""

from fastapi.testclient import TestClient

from app.domain.psg_protocol import PsgProtocol, summarize, ventilation_text
from app.fhir.psg_protocol import build_response
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
TIMES = ["21:45", "22:30", "23:15", "00:00", "00:45"]
BODY = {
    "measured_on": "2026-11-10", "exam": "titrace", "height_cm": 158, "weight_kg": 72, "neck_cm": 34, "bed": 3,
    "device": "Nox", "doctor": "MUDr. Fiktivní", "pillows": 2, "head_raised": False, "bp": "135/85", "pulse": 72,
    "temp_c": 36.6, "ess": 8, "av_consent": True, "lights_out": "21:00",
    "connected": {"by": "Sestra A", "time": "20:30", "comment": "bez potíží"},
    "disconnected": {"by": "Sestra B", "time": "06:50"},
    "rows": [{"time": t, "stage": s, "spo2_max": 97, "spo2_min": m, "position": pos, "snoring": sn}
             for t, s, m, pos, sn in zip(TIMES, ["W", "2", "3", "R", "2"], [95, 91, 90, 92, 93],
                                         ["BK", "BK", "L", "R", "BK"], [False, True, True, False, True], strict=True)],
    "mask_type": "FF", "mask_model": "AirFit F20", "mask_size": "M",
    "ventilation": {"mode": "CPAP", "cpap_pressure": 9, "epr": 2},
    "notes": "Pacient se jednou budil na WC.", "conclusion": "Titrace bez komplikací.", "patient_signed": True,
    "nurse_signed_by": "Sestra B",
}


def test_validation_rejects_bad_values():
    for bad in ({"bp": "12080"}, {"ess": 30}, {"lights_out": "25:00"}, {"mask_type": "x"}, {"bed": 9},
                {"rows": [{"time": "22:30", "spo2_min": 20}]}, {"measured_on": "dnes"}):
        r = client.post("/api/v1/patients/S001/psg-protocol", headers=AUTH, json={**BODY, **bad})
        assert r.status_code == 422, bad
    assert client.post("/api/v1/patients/S999/psg-protocol", headers=AUTH, json=BODY).status_code == 404


def test_ventilation_text():
    assert ventilation_text({"mode": "CPAP", "cpap_pressure": 9, "epr": 2}) == "CPAP 9 cm H2O, EPR 2"
    assert ventilation_text({"mode": "BiPAP", "ipap": 14, "epap": 8}) == "BiPAP IPAP 14 / EPAP 8 cm H2O"
    assert ventilation_text({"mode": "ASV", "asv_epap": 6, "min_ps": 3, "max_ps": 10}).startswith("ASV EPAP 6")
    assert ventilation_text({}) is None and ventilation_text({"mode": "CPAP"}) is None


def test_summary_only_states_what_was_written():
    s = summarize(PsgProtocol(**BODY).model_dump(mode="json"))
    assert "Nejnižší zapsaná SpO2 90 %" in s["text"] and "poloha na zádech v 3" in s["text"]
    assert "CPAP 9 cm H2O" in s["text"] and "Souhlas s audio a video záznamem: ano." in s["text"]
    assert s["table"]["rows"][1][:2] == ["22:30", "2"] and s["table"]["rows"][1][5].startswith("chrápání")
    empty = summarize(PsgProtocol(measured_on="2026-11-10").model_dump(mode="json"))
    assert "údaj chybí" in empty["text"] and empty["table"] is None  # nic se nedomýšlí


def test_fhir_questionnaire_response():
    qr = build_response("S001", "S001-psgprot-20261110-01", PsgProtocol(**BODY).model_dump(mode="json"))
    assert qr["resourceType"] == "QuestionnaireResponse" and qr["subject"] == {"reference": "Patient/S001"}
    ids = {i["linkId"] for i in qr["item"]}
    assert {"exam", "bp", "connected", "ventilation", "row", "av_consent"} <= ids
    assert next(i for i in qr["item"] if i["linkId"] == "bp")["answer"] == [{"valueString": "135/85"}]
    assert sum(1 for i in qr["item"] if i["linkId"] == "row") == 5


def test_create_list_and_report_link():
    r = client.post("/api/v1/patients/S001/psg-protocol", headers=AUTH, json=BODY)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["id"].startswith("S001-psgprot-20261110-") and j["stored"] in ("fhir", "outbox")
    assert "typ masky" not in j["missing"] and "noční zápis po 45 minutách" not in j["missing"]
    lst = client.get("/api/v1/patients/S001/psg-protocols", headers=AUTH).json()
    assert lst[0]["id"] == j["id"] and lst[0]["rows"] == 5
    assert client.get(f"/api/v1/psg-protocols/{j['id']}", headers=AUTH).json()["bed"] == 3
    assert client.get("/api/v1/psg-protocols/nope", headers=AUTH).status_code == 404

    rep = client.post("/api/v1/reports", headers=AUTH, json={"patient_id": "S001", "template": "psg-titrace"}).json()
    sec = next(s for s in rep["sections"] if s["key"] == "protokol")
    assert "CPAP 9 cm H2O" in sec["text"] and "AirFit F20" in sec["text"]
    assert any(t["key"] == "noc-protokol" for t in rep["tables"])
    assert "Noční protokol po 45 minutách" in rep["text_mono"]
    assert f"QuestionnaireResponse/{j['id']}" in rep["provenance"]["sources"]


def test_minimal_protocol_lists_missing():
    r = client.post("/api/v1/patients/S002/psg-protocol", headers=AUTH, json={"measured_on": "2026-01-02"}).json()
    assert "souhlas s audio a video záznamem" in r["missing"] and "závěr technika" in r["missing"]
