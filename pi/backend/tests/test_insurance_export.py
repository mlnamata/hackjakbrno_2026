from fastapi.testclient import TestClient

from app.main import app
from app.reports.pdf import font_path

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_manifest_lists_five_documents_with_status():
    m = client.get("/api/v1/patients/S001/insurance-export?format=json", headers=AUTH).json()
    assert [d["label"] for d in m["documents"]] == ["Zpráva z polygrafie", "Zpráva z titrace PSG", "Kontrola PAP",
                                                    "Příloha k žádosti o PAP", "Noční protokol (PSG)"]
    assert {d["status"] for d in m["documents"]} <= {"final", "draft", "missing"}
    # S001 má polygrafii v datech → aspoň koncept, ne „chybí“
    assert m["documents"][0]["status"] in ("final", "draft")
    assert client.get("/api/v1/patients/NOPE/insurance-export", headers=AUTH).status_code == 404


def test_finalized_report_is_preferred_over_draft():
    rep = client.post("/api/v1/reports", headers=AUTH, json={"patient_id": "S001", "template": "pg"}).json()
    client.post(f"/api/v1/reports/{rep['id']}/finalize", headers=AUTH, json={"signed_by": "test"})
    m = client.get("/api/v1/patients/S001/insurance-export?format=json", headers=AUTH).json()
    pg = m["documents"][0]
    assert pg["status"] == "final" and pg["source"].startswith("S001-rep-")


def test_pdf_bundle():
    r = client.get("/api/v1/patients/S011/insurance-export", headers=AUTH)
    if not font_path():
        assert r.status_code == 503
        return
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert r.content[:5] == b"%PDF-" and "podklady-pojistovna" in r.headers["content-disposition"]
