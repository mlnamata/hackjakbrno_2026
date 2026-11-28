"""Příjem pacienta z NIS podle RČ (#50): oba konektory, existující vs. nový pacient, MPI, maskování."""

from fastapi.testclient import TestClient

from app import store
from app.connectors import nis_directory, registry
from app.connectors.nis_a_hl7v2 import build_qry_a19, parse_adr_a19
from app.domain import mpi
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_directory_uses_synthetic_rc_only():
    """Fiktivní RČ nesmí být platné (kontrolní číslice), jinak by je CI zablokovala a mohla by jít o skutečnou osobu."""
    assert all(mpi.rc_status(p["rc"]) == "synthetic" for p in nis_directory.DIRECTORY)


def test_hl7_query_and_response_roundtrip():
    q = build_qry_a19("5453014170")
    assert q.startswith("MSH|") and "QRY^A19" in q and "5453014170^^^RCIS" in q
    conn = registry.CONNECTORS["nis-a"]
    d = conn.fetch_patient("5453014170")
    assert d
    assert (d.family, d.given, d.birth_date, d.sex, d.insurer) == ("Hrubá", "Alena", "1954-03-01", "female", "111")
    assert "QRY^A19" in d.exchange and "ADR^A19" in d.exchange and "PID|1||5453014170" in d.exchange
    assert conn.fetch_patient("9999999999") is None
    assert parse_adr_a19("MSH|^~\\&|x\rMSA|AE|1|nenalezen") is None


def test_fhir_search_on_nis_b():
    d = registry.CONNECTORS["nis-b"].fetch_patient("6605012280")
    assert d and d.family == "Kratochvíl" and d.sex == "male" and d.source == "nis-b"
    assert "Patient?identifier=https://ncez.mzcr.cz/fhir/sid/rcis|6605012280" in d.exchange
    assert registry.CONNECTORS["nis-b"].fetch_patient("0000000000") is None


def test_existing_patient_found_via_mpi_in_both_nis():
    for nis in ("nis-a", "nis-b"):
        store.set_setting("active_nis", nis)
        r = client.post("/api/v1/patients", headers=AUTH, json={"rc": "545301/4170"})
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["status"] == "existing" and j["patient_id"] == "S001" and j["source"] == nis
        assert j["display"].startswith("S001 · žena")
        assert j["masked"] == {"initials": "A. H.", "birth_year": 1954, "sex": "female", "insurer": "111"}
        assert "Hrubá" not in str(j) and "Alena" not in str(j)  # jméno ani celé RČ do UI nejde
        assert "5453014170" not in str(j)
        assert "H***" in j["exchange"] and "545301****" in j["exchange"]
    store.set_setting("active_nis", "nis-a")


def test_new_patient_created_once_in_both_nis():
    store.set_setting("active_nis", "nis-b")
    first = client.post("/api/v1/patients", headers=AUTH, json={"rc": "7511201000"}).json()
    assert first["status"] == "created" and first["patient_id"].startswith("S")
    assert first["stored"] in ("fhir", "outbox")
    assert first["display"].startswith(f"{first['patient_id']} · muž") and first["masked"]["initials"] == "T. V."
    store.set_setting("active_nis", "nis-a")
    again = client.post("/api/v1/patients", headers=AUTH, json={"rc": "751120 1000"}).json()
    assert again["status"] == "existing" and again["patient_id"] == first["patient_id"]  # žádný duplicitní pacient


def test_errors_invalid_unknown():
    assert client.post("/api/v1/patients", headers=AUTH, json={"rc": "123"}).status_code == 422
    assert client.post("/api/v1/patients", headers=AUTH, json={"rc": "8001010002"}).status_code in (404, 422)
    unknown = client.post("/api/v1/patients", headers=AUTH, json={"rc": "6208011110"})
    assert unknown.status_code in (404, 422)
