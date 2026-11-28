"""Personál začne konverzaci s pacientem a přepíše text z fotky od pacienta do záznamu."""

import io

from fastapi.testclient import TestClient

from app.main import app
from app.services import patient_files

H = {"Authorization": "Bearer test-token"}
c = TestClient(app, headers=H)


def test_staff_starts_thread_and_patient_sees_it():
    r = c.post("/api/v1/threads", json={"patient_id": "S010", "text": "Pošlete prosím fotku štítku přístroje.",
                                        "author_label": "Sestra Jana"})
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["topic_label"] == "Žádost ambulance" and t["status_label"] == "čeká na pacienta"
    assert t["messages"][0]["author"] == "staff" and t["messages"][0]["author_label"] == "Sestra Jana"
    tok = c.get("/api/v1/patients/S010/app").json()["token"]
    mine = c.get(f"/api/v1/patient-app/{tok}/threads").json()
    assert any(x["id"] == t["id"] and x["status_label"] == "odpovězeno" for x in mine)
    notes = c.get(f"/api/v1/patient-app/{tok}/notifications").json()
    note = next(n for n in notes if n.get("thread_id") == t["id"])
    assert note["title"] == "Zpráva ze spánkové ambulance"
    # pacient odpoví → vlákno čeká na personál
    back = c.post(f"/api/v1/patient-app/{tok}/threads/{t['id']}/messages", json={"text": "Posílám."}).json()
    assert back["status"] == "open"


def test_staff_thread_validation():
    assert c.post("/api/v1/threads", json={"patient_id": "S9999", "text": "x"}).status_code == 404
    assert c.post("/api/v1/threads", json={"patient_id": "S010", "text": "   "}).status_code == 422
    assert c.post("/api/v1/threads", json={"patient_id": "S010", "text": "x", "topic": "nic"}).status_code == 422
    assert c.post("/api/v1/threads", json={"patient_id": "x; drop", "text": "x"}).status_code == 422


def test_ocr_of_attachment_and_save_as_document(monkeypatch):
    # OCR (tesseract) na CI není: přečtení textu nahradíme, zbytek cesty je skutečný
    monkeypatch.setattr(patient_files, "extract_text", lambda kind, data: ("Výrobní číslo 2309-AB", "ocr"))
    tok = c.get("/api/v1/patients/S010/app").json()["token"]
    t = c.post("/api/v1/threads", json={"patient_id": "S010", "text": "Fotku štítku prosím."}).json()
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 64
    r = c.post(f"/api/v1/patient-app/{tok}/threads/{t['id']}/attachment",
               files={"file": ("stitek.png", io.BytesIO(png), "image/png")})
    assert r.status_code == 200, r.text
    att = r.json()["messages"][-1]["attachment"]
    assert att["kind"] == "image" and att["text_method"] == "ocr"
    o = c.post(f"/api/v1/patients/S010/files/{att['id']}/ocr").json()
    assert o["text"] == "Výrobní číslo 2309-AB" and o["method"] == "ocr"
    assert c.post("/api/v1/patients/S010/files/nope/ocr").status_code == 404
    d = c.post("/api/v1/patients/S010/documents", json={
        "title": "Přepis přílohy od pacienta", "date": "2026-11-28", "text": o["text"], "signed_by": "Sestra",
        "ai": True, "source_file": att["id"]})
    assert d.status_code == 200, d.text
    from app.fhir import records
    doc = records.get("DocumentReference", d.json()["id"])
    assert doc["relatesTo"][0]["target"]["reference"] == f"DocumentReference/{att['id']}"
    assert doc["meta"]["security"][0]["code"] == "AIAST"
