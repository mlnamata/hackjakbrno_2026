from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def create(pid, tpl):
    return client.post("/api/v1/reports", headers=AUTH, json={"patient_id": pid, "template": tpl})


def test_same_template_different_data():
    a, b = create("S001", "pg").json(), create("S010", "pg").json()
    assert a["title"] == b["title"] == "Zpráva z polygrafického vyšetření"
    assert "38,8" in a["text_mono"] and "S010" in b["text_mono"] and a["text_mono"] != b["text_mono"]
    assert a["id"].startswith("S001-rep-") and "Doporučení" in a["text_mono"]
    assert "těžká" in next(s for s in a["sections"] if s["key"] == "doporuceni")["text"]


def test_kontrola_pap_s002_and_errors():
    r = create("S002", "ambulantni-kontrola-pap").json()
    assert "Noci s užitím ≥ 4 h" in r["text_mono"] and "99979" in r["text_mono"]
    assert create("S002", "pg").status_code == 422  # S002 nemá PG v datech
    assert create("NOPE", "pg").status_code == 404
    assert create("S001", "neexistuje").status_code == 422


def test_edit_finalize_export_send_both_nis():
    r = create("S001", "psg-titrace").json()
    rid = r["id"]
    u = client.put(
        f"/api/v1/reports/{rid}",
        headers=AUTH,
        json={"sections": [{"key": "zaver", "text": "Titrace s výborným efektem (upraveno)."}]},
    ).json()
    assert next(s for s in u["sections"] if s["key"] == "zaver")["edited"] is True
    assert "(upraveno)" in u["text_mono"]
    f = client.post(f"/api/v1/reports/{rid}/finalize", headers=AUTH, json={"signed_by": "MUDr. Demo"}).json()
    assert f["status"] == "final" and f["composition_id"] == f"Composition/{rid}"
    assert client.put(f"/api/v1/reports/{rid}", headers=AUTH, json={"sections": []}).status_code == 409
    assert client.get(f"/api/v1/reports/{rid}/export?format=text", headers=AUTH).text.startswith(
        "Zpráva z polysomnografie"
    )
    assert "ORU^R01" in client.get(f"/api/v1/reports/{rid}/export?format=hl7", headers=AUTH).text
    assert client.get(f"/api/v1/reports/{rid}/export?format=fhir", headers=AUTH).json()["type"] == "transaction"
    for nis in ("nis-a", "nis-b"):
        s = client.post(f"/api/v1/reports/{rid}/send", headers=AUTH, json={"nis": nis}).json()
        assert s["nis"] == nis and s["status"] == "delivered"
    assert client.get("/api/v1/patients/S001/reports", headers=AUTH).json()[0]["status"] in ("final", "draft")


def test_imported_full_table_appears_in_report(monkeypatch):
    """Po importu Nox obsahuje zpráva celou tabulku respiračních událostí (ne jen souhrn)."""
    import copy
    from pathlib import Path

    from app.services import datastore, imports

    src = Path(__file__).resolve().parents[3] / "data/vzory/nox_S001_pg.json"
    p = imports.create_preview("nox", "nox.json", src.read_bytes())
    extra = imports.fhir_resources(p, "test")
    data = copy.deepcopy(datastore.snapshot())
    data["S001"]["Observation"].extend(r for r in extra if r["resourceType"] == "Observation")
    rep = next(r for r in extra if r["resourceType"] == "DiagnosticReport")
    data["S001"]["DiagnosticReport"] = [r for r in data["S001"]["DiagnosticReport"] if r["id"] != rep["id"]] + [rep]
    monkeypatch.setattr(datastore, "snapshot", lambda force=False: data)
    r = create("S001", "pg").json()
    assert "Přehled respiračních událostí" in r["text_mono"] and "Hypoventilace" in r["text_mono"]


def test_nis_b_observations_have_time_and_ess_is_integer():
    """#49: Observation ve zprávě má effectiveDateTime a ESS je valueInteger (ne valueQuantity)."""
    from app.connectors.base import ClinicalReport
    from app.connectors.nis_b_fhir import build_bundle

    rep = ClinicalReport(report_id="S001-rep-x", patient_id="S001", patient_display="S001", title="t",
                         authored="2026-11-28T09:00:00+00:00", author="a",
                         observations=[{"code": "ess-total", "display": "ESS", "value": 8, "unit": "{score}"},
                                       {"code": "ahi", "display": "AHI", "value": 38.8, "unit": "/h"}])
    obs = [e["resource"] for e in build_bundle(rep)["entry"] if e["resource"]["resourceType"] == "Observation"]
    assert all(o["effectiveDateTime"] == "2026-11-28T09:00:00+00:00" for o in obs)
    assert obs[0]["valueInteger"] == 8 and "valueQuantity" not in obs[0]
    assert obs[1]["valueQuantity"]["unit"] == "/h"
