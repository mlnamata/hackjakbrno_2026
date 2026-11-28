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
    assert create("S023", "psg-titrace").status_code == 422  # S023 nemá titraci (bez PAP)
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


def test_zadost_pap_prefills_and_flags_missing_orl():
    """#55: příloha k žádosti o PAP se předvyplní, chybějící ORL je blokující a finalizace chce potvrzení."""
    r = client.post("/api/v1/reports", headers=AUTH, json={"patient_id": "S001", "template": "zadost-pap"})
    assert r.status_code == 200
    rep = r.json()
    keys = [s["key"] for s in rep["sections"]]
    assert keys == ["diagnoza", "spavost", "titrace", "komorbidity", "uplnost"]
    diag = rep["sections"][0]["text"]
    assert "AHI 38,8/h" in diag and "těžká" in diag.lower()
    assert any(w["code"] == "missing_orl" and w["blocking"] for w in rep["warnings"])
    assert "CHYBÍ: ORL vyšetření" in rep["sections"][-1]["text"]
    assert "ORL" in rep["text_mono"]

    blocked = client.post(f"/api/v1/reports/{rep['id']}/finalize", headers=AUTH, json={})
    assert blocked.status_code == 409 and blocked.json()["detail"]["error"] == "incomplete_confirm_required"
    assert any("ORL" in m for m in blocked.json()["detail"]["missing"])

    ok = client.post(f"/api/v1/reports/{rep['id']}/finalize", headers=AUTH, json={"confirm_incomplete": True})
    assert ok.status_code == 200 and ok.json()["status"] == "final"


def test_zadost_pap_complete_when_orl_present_and_not_blocking():
    from app.reports import render
    from app.services import datastore
    from app.services.patient_view import PatientView

    data = datastore.snapshot()
    res = {k: list(v) if isinstance(v, list) else v for k, v in data["S001"].items()}
    res["DocumentReference"] = [{"resourceType": "DocumentReference", "id": "S001-orl", "description": "ORL"}]
    v = PatientView(res, datastore.demo_today(data))
    assert render.has_orl(v) and all(c["present"] for c in render.completeness(v))
    assert not render.build(v, "zadost-pap")["warnings"]
    assert render.has_orl(PatientView(data["S001"], datastore.demo_today(data))) is False  # S001: ORL ve zdroji chybí


def test_ai_draft_marks_section_and_requires_confirmation_flow():
    r = create("S001", "pg").json()
    rid = r["id"]
    d = client.post(f"/api/v1/reports/{rid}/ai-draft", headers=AUTH, json={"section_keys": ["doporuceni"]})
    assert d.status_code == 200
    body = d.json()
    sec = next(s for s in body["sections"] if s["key"] == "doporuceni")
    assert sec["ai"] is True and sec["edited"] is False and sec["text"]
    assert body["provenance"]["ai_model"].startswith("mock")  # bez klíče: mock, nic se nevymýšlí
    assert all(not s["ai"] for s in body["sections"] if s["key"] != "doporuceni")
    bad = client.post(f"/api/v1/reports/{rid}/ai-draft", headers=AUTH, json={"section_keys": ["neni"]})
    assert bad.status_code == 422
    assert client.post(f"/api/v1/reports/{rid}/ai-draft", headers=AUTH, json={"section_keys": []}).status_code == 422
    client.post(f"/api/v1/reports/{rid}/finalize", headers=AUTH, json={"signed_by": "test"})
    final = client.post(f"/api/v1/reports/{rid}/ai-draft", headers=AUTH, json={"section_keys": ["doporuceni"]})
    assert final.status_code == 409


def test_ai_draft_empty_section_says_missing():
    from app.ai.draft import draft_section
    rep = {"sections": [{"key": "x", "title": "X", "text": "  "}], "text_mono": ""}
    assert draft_section(rep, "x")[0] == "údaj chybí"
