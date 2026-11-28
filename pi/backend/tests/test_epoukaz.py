# ruff: noqa: E501
"""ePoukaz podle AMIS*HD: formulář, stavový automat, akce lékaře, Načíst změny a historie objednávek."""

import pytest
from fastapi.testclient import TestClient

from app import store
from app.domain import epoukaz as dom
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def _draft(pid="S001", code="maska", **over):
    d = client.get(f"/api/v1/patients/{pid}/epoukaz-draft?code={code}", headers=AUTH).json()["doc"]
    return {**d, **over}


def _save(doc, pid="S001"):
    return client.post("/api/v1/epoukaz", headers=AUTH, json={"patient_id": pid, "doc": doc, "signed_by": "MUDr. Test"})


def _issue(epk_id, ack=None):
    return client.post(f"/api/v1/epoukaz/{epk_id}/vystavit", headers=AUTH, json={"acknowledged": ack or [], "signed_by": "MUDr. Test"})


def _all_keys(pid, code):
    return [w["key"] for w in client.post("/api/v1/orders/check", headers=AUTH,
                                          json={"patient_id": pid, "items": [{"code": code, "qty": 1}]}).json()["warnings"]]


def test_domain_validation_and_transitions():
    d = dom.default_document(__import__("datetime").date(2026, 11, 28))
    assert d["valid_until"] == "2026-12-28"  # 30 dní jako listinný poukaz
    d["needs_approval"] = True
    errs = dom.validate(d)
    assert "Diagnóza je povinná" in errs and "Specifikace požadavku je povinná" in errs and "Zdůvodnění je povinné" in errs
    assert dom.validate({**d, "valid_until": "2028-01-01"}) and "Platnost ePoukazu je nejvýše 1 rok" in dom.validate({**d, "valid_until": "2028-01-01"})
    assert dom.on_issue({"needs_approval": False}) == ("predepsany", "nevyzaduje")
    assert dom.on_issue({"needs_approval": True}) == ("predepsany", "ke_schvaleni")
    assert dom.on_issue({"needs_approval": True, "needs_dispensary_documents": True}) == ("ceka_na_podklady", "ke_schvaleni")
    assert dom.doctor_action("predepsany", "nevyzaduje", "storno")[0] == "zruseny"
    with pytest.raises(dom.TransitionError):
        dom.doctor_action("predepsany", "schvaleny", "storno")  # už schválený se neruší
    with pytest.raises(dom.TransitionError):
        dom.external_event("predepsany", "ke_schvaleni", "vydejna", "pripravuje")  # nelze vydávat bez schválení
    assert dom.external_event("predepsany", "schvaleny", "vydejna", "pripravuje") == ("pripravovany", "schvaleny")
    assert dom.external_event("pripravovany", "nevyzaduje", "vydejna", "nedokonceny")[0] == "nedokonceny_vydej"
    with pytest.raises(dom.TransitionError):
        dom.external_event("castecne_vydany", "nevyzaduje", "vydejna", "nedokonceny")  # jen první výdej


def test_save_requires_mandatory_fields_and_draft_is_prefilled():
    r = client.get("/api/v1/patients/S001/epoukaz-draft?code=maska", headers=AUTH).json()
    assert r["doc"]["diagnosis"]["code"] == "G47.3" and r["doc"]["item"]["name"] == "maska" and r["patient"]["display"].startswith("S001")
    assert r["doc"]["issuer"]["workplace"] and r["doc"]["reimbursement"] == "UHR1"
    bad = _save(_draft(diagnosis={"code": None, "name": None}))
    assert bad.status_code == 422 and "Diagnóza je povinná" in bad.json()["detail"]["errors"]
    ok = _save(_draft())
    assert ok.status_code == 200 and ok.json()["state"] == "rozpracovany" and ok.json()["number"] is None
    assert "vystavit" in ok.json()["actions"]


def test_issue_needs_acknowledgement_then_states_and_sms():
    e = _save(_draft("S001", "maska")).json()
    keys = _all_keys("S001", "maska")
    assert keys, "před nárokem má maska výstrahy"
    assert _issue(e["id"]).status_code == 409  # bez „Beru na vědomí“ nic neodejde
    r = _issue(e["id"], keys)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["number"].startswith("SIM") and j["state"] == "predepsany" and j["approval"] == "nevyzaduje"
    assert j["sms"]["status"] in ("delivered", "no_contact", "not_requested") and j["stored"] in ("fhir", "outbox")
    assert _issue(e["id"], keys).status_code == 409  # podruhé už ne
    assert client.put(f"/api/v1/epoukaz/{e['id']}", headers=AUTH, json={"patient_id": "S001", "doc": _draft()}).status_code == 409


def test_approval_workflow_with_simulator_and_load_changes():
    doc = _draft("S002", "pristroj", justification="Opotřebovaný přístroj, adherence dobrá.", request_spec="PAP přístroj APAP",
                 needs_dispensary_documents=True)
    e = _save(doc, "S002").json()
    j = _issue(e["id"], _all_keys("S002", "pristroj")).json()
    assert (j["state"], j["approval"]) == ("ceka_na_podklady", "ke_schvaleni") and "storno" in j["actions"]

    def ev(actor, event):
        return client.post(f"/api/v1/sim/epoukaz/{e['id']}/event", headers=AUTH, json={"actor": actor, "event": event})

    assert ev("vydejna", "pripravuje").status_code == 409  # čeká se na schválení
    assert ev("vydejna", "podklady_pripravuji").status_code == 200 and ev("vydejna", "podklady_dodala").status_code == 200
    d0 = client.get(f"/api/v1/epoukaz/{e['id']}", headers=AUTH).json()
    assert d0["state"] == "ceka_na_podklady" and d0["pending_events"] == 2  # bez „Načíst změny“ se nic nezměnilo
    ch = client.post("/api/v1/epoukaz/nacist-zmeny", headers=AUTH).json()
    assert e["id"] in ch["changed"] and ch["events_applied"] >= 2
    only = client.get("/api/v1/epoukaz/prehled?only_changes=true", headers=AUTH).json()
    assert any(x["id"] == e["id"] and x["changed"] and x["patient_display"].startswith("S002") for x in only)
    opened = client.get(f"/api/v1/epoukaz/{e['id']}?open=true", headers=AUTH).json()
    assert opened["state"] == "vydejna_dodala_podklady" and not any(x["id"] == e["id"] for x in
                                                                    client.get("/api/v1/epoukaz/prehled?only_changes=true", headers=AUTH).json())

    a = client.post(f"/api/v1/epoukaz/{e['id']}/akce", headers=AUTH, json={"action": "podklady_dodany"}).json()
    assert (a["state"], a["approval"]) == ("predepsany", "ke_schvaleni")
    assert ev("zp", "prevzato").status_code == 200 and ev("zp", "schvaleno").status_code == 200
    client.post("/api/v1/epoukaz/nacist-zmeny", headers=AUTH)
    s = client.get(f"/api/v1/epoukaz/{e['id']}?open=true", headers=AUTH).json()
    assert s["approval"] == "schvaleny" and "storno" not in s["actions"]  # schválený se neruší
    assert ev("vydejna", "pripravuje").status_code == 200 and ev("vydejna", "plne").status_code == 200
    client.post("/api/v1/epoukaz/nacist-zmeny", headers=AUTH)
    assert client.get(f"/api/v1/epoukaz/{e['id']}", headers=AUTH).json()["state"] == "plne_vydany"
    assert client.post(f"/api/v1/epoukaz/{e['id']}/akce", headers=AUTH, json={"action": "storno"}).status_code == 409


def test_doctor_marks_insurer_decision_and_storno():
    doc = _draft("S011", "pristroj", justification="Důvod", request_spec="PAP přístroj")
    e = _save(doc, "S011").json()
    _issue(e["id"], _all_keys("S011", "pristroj"))
    z = client.post(f"/api/v1/epoukaz/{e['id']}/akce", headers=AUTH, json={"action": "zamitnuto_zp"}).json()
    assert z["approval"] == "zamitnuty" and z["sms"]["status"] in ("delivered", "no_contact", "not_requested")
    e2 = _save(_draft("S011", "filtry"), "S011").json()
    st = client.post(f"/api/v1/epoukaz/{e2['id']}/akce", headers=AUTH, json={"action": "storno"}).json()
    assert st["state"] == "zruseny" and client.post(f"/api/v1/epoukaz/{e2['id']}/akce", headers=AUTH, json={"action": "storno"}).status_code == 409
    assert client.post(f"/api/v1/epoukaz/{e2['id']}/akce", headers=AUTH, json={"action": "nesmysl"}).status_code == 422


def test_order_history_drives_entitlements_and_size():
    pid = "S010"
    h0 = client.get(f"/api/v1/patients/{pid}/order-history", headers=AUTH).json()
    mask0 = next(i for i in h0["items"] if i["code"] == "maska")
    assert mask0["last"] is None
    doc = _draft(pid, "maska")
    doc["item"]["size"] = "M"
    e = _save(doc, pid).json()
    _issue(e["id"], _all_keys(pid, "maska"))
    h1 = client.get(f"/api/v1/patients/{pid}/order-history", headers=AUTH).json()
    mask = next(i for i in h1["items"] if i["code"] == "maska")
    assert mask["last"]["size"] == "M" and mask["last"]["number"].startswith("SIM")
    assert mask["suggested"] is False and mask["entitled_now"] is False  # právě objednáno: další nárok až za rok
    assert mask["due"] > "2027-11-01"
    nxt = client.get(f"/api/v1/patients/{pid}/epoukaz-draft?code=maska", headers=AUTH).json()
    assert nxt["doc"]["item"]["size"] == "M" and nxt["last"]["epoukaz_id"] == e["id"]  # velikost z minulé objednávky
    warns = client.post("/api/v1/orders/check", headers=AUTH,
                        json={"patient_id": pid, "items": [{"code": "maska", "qty": 1}]}).json()["warnings"]
    assert any(w["code"] == "ordered_recently" for w in warns)  # opakovaná objednávka se pozná z historie poukazů


def test_browser_filters_by_patient():
    rows = client.get("/api/v1/epoukaz?patient_id=S010", headers=AUTH).json()
    assert rows and all(r["patient_id"] == "S010" for r in rows)
    assert client.get("/api/v1/epoukaz?patient_id=S010&types=foniatricka", headers=AUTH).json() == []
    assert store.list_epoukaz("S010")
