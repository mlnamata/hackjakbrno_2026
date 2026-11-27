"""#24: PDF export zprávy, čeština v embedovaném fontu, text_mono 1:1."""

import io

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.reports import pdf

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


@pytest.mark.skipif(pdf.font_path() is None, reason="bez fontu s diakritikou (Docker má fonts-dejavu-core)")
def test_pdf_export_has_czech_text():
    import pdfplumber

    rep = client.post("/api/v1/reports", headers=AUTH, json={"patient_id": "S001", "template": "pg"}).json()
    r = client.get(f"/api/v1/reports/{rep['id']}/export", params={"format": "pdf"}, headers=AUTH)
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf" and r.content[:4] == b"%PDF"
    with pdfplumber.open(io.BytesIO(r.content)) as doc:
        text = "\n".join(p.extract_text() or "" for p in doc.pages)
    assert "S001" in text and any(w in text for w in ("Zpráva", "Přehled", "Závěr"))  # diakritika přežila


def test_pdf_without_font_is_503(monkeypatch):
    monkeypatch.setattr(pdf, "font_path", lambda: None)
    rep = client.post("/api/v1/reports", headers=AUTH, json={"patient_id": "S001", "template": "pg"}).json()
    assert client.get(f"/api/v1/reports/{rep['id']}/export", params={"format": "pdf"}, headers=AUTH).status_code == 503
