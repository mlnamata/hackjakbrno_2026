"""Složka pacienta, soubory ve FHIR a přílohy v chatu (#92)."""

import base64
import io
import zipfile

from fastapi.testclient import TestClient

from app.main import app
from app.services import patient_files

H = {"Authorization": "Bearer test-token"}
c = TestClient(app, headers=H)
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64


def _docx(text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(
            "word/document.xml",
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
            f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>",
        )
    return buf.getvalue()


def test_sniff_by_content_not_extension():
    assert patient_files.sniff("x.txt", b"%PDF-1.7 ...")[0] == "pdf"
    assert patient_files.sniff("foto.pdf", PNG) == ("image", "image/png")
    assert patient_files.sniff("a.docx", _docx("Ahoj"))[0] == "docx"
    assert patient_files.sniff("zprava.hl7", b"MSH|^~\\&|AMIS|FN\rPID|1\r")[0] == "hl7"
    assert patient_files.sniff("poznamka.txt", "Pacient udává únik.".encode())[0] == "text"
    try:
        patient_files.sniff("virus.exe", b"MZ\x90\x00\x03\x00\x00\x00\x04\x00\xff\xff\x00\x00")
        raise AssertionError("binární soubor měl být odmítnut")
    except patient_files.FileRejected as e:
        assert e.code == "unsupported_file"


def test_upload_text_and_docx_converted_to_fhir(fhir):
    r = c.post(
        "/api/v1/patients/S001/files",
        files={"file": ("nalez.txt", "ORL nález: hypertrofie tonzil.".encode())},
        data={"title": "ORL vyšetření"},
    )
    assert r.status_code == 200, r.text
    f = r.json()
    assert f["kind"] == "text" and f["title"] == "ORL vyšetření" and f["text_method"] == "plain"
    assert "hypertrofie" in f["text_preview"]
    # originál jako Binary + DocumentReference s odkazem a vytaženým textem
    doc = c.get(f"/api/v1/patients/S001/files/{f['id']}/fhir").json()
    assert doc["resourceType"] == "DocumentReference" and doc["subject"]["reference"] == "Patient/S001"
    assert doc["content"][0]["attachment"]["url"] == f"Binary/{f['id']}"
    assert "hypertrofie" in base64.b64decode(doc["content"][1]["attachment"]["data"]).decode()
    assert "extension" not in doc  # interní řádek aplikace se ven neukazuje
    assert c.get(f"/api/v1/patients/S001/files/{f['id']}").content == "ORL nález: hypertrofie tonzil.".encode()
    assert "hypertrofie" in c.get(f"/api/v1/patients/S001/files/{f['id']}/text").text

    d = c.post("/api/v1/patients/S001/files", files={"file": ("zprava.docx", _docx("Závěr: těžká OSA"))}).json()
    assert d["kind"] == "docx" and "těžká OSA" in d["text_preview"]
    # cizí pacient soubor neuvidí
    assert c.get(f"/api/v1/patients/S002/files/{f['id']}").status_code == 404


def test_upload_rejects_and_limits(fhir):
    assert (
        c.post("/api/v1/patients/S001/files", files={"file": ("x.exe", b"MZ\x90\x00\xff\xfe\x00\x01")}).status_code
        == 415
    )
    assert c.post("/api/v1/patients/S001/files", files={"file": ("prazdny.txt", b"")}).status_code == 422
    assert c.post("/api/v1/patients/S999/files", files={"file": ("a.txt", b"x")}).status_code == 404


def test_folder_collects_everything(fhir):
    c.post("/api/v1/patients/S001/files", files={"file": ("ukazka.txt", b"Nox T3 polygrafie, AHI 38,8")})
    folder = c.get("/api/v1/patients/S001/folder").json()
    cats = {i["category"] for i in folder["items"]}
    assert {"file", "diagnostics", "questionnaire"} <= cats
    f = next(i for i in folder["items"] if i["category"] == "file" and i["title"] == "ukazka.txt")
    assert f["download"].endswith(f["id"]) and f["fhir"] == f"DocumentReference/{f['id']}"
    assert f["file"]["import_kind"] == "nox"  # rozpoznaný export: jde poslat do strukturovaného importu
    assert folder["counts"]["file"] >= 1 and folder["items"] == sorted(
        folder["items"], key=lambda i: i["date"], reverse=True
    )
    assert c.get("/api/v1/patients/S999/folder").status_code == 404


def test_chat_attachments_both_ways(fhir):
    tok = c.get("/api/v1/patients/S010/app").json()["token"]
    t = c.post(f"/api/v1/patient-app/{tok}/threads", json={"topic": "maska", "text": "Posílám fotku masky."}).json()
    r = c.post(
        f"/api/v1/patient-app/{tok}/threads/{t['id']}/attachment",
        files={"file": ("maska.png", PNG)},
        data={"text": "Otlak na nose"},
    )
    assert r.status_code == 200, r.text
    m = r.json()["messages"][-1]
    assert (
        m["text"] == "Otlak na nose" and m["attachment"]["kind"] == "image" and m["image_url"] == m["attachment"]["url"]
    )
    assert c.get(m["attachment"]["url"]).content == PNG
    # personál pošle PDF návod
    pdf = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"
    s = c.post(
        f"/api/v1/threads/{t['id']}/attachment", files={"file": ("navod.pdf", pdf)}, data={"author_label": "Sestra"}
    ).json()
    att = s["messages"][-1]["attachment"]
    assert s["messages"][-1]["author_label"] == "Sestra" and att["name"] == "navod.pdf"
    assert att["url"].startswith("/api/v1/patients/S010/files/")
    # pacient si ho stáhne přes svůj token, cizí vlákno ne
    mine = c.get(f"/api/v1/patient-app/{tok}/threads/{t['id']}").json()["messages"][-1]["attachment"]["url"]
    assert c.get(mine).content == pdf
    # příloha je i ve složce pacienta
    files = [i for i in c.get("/api/v1/patients/S010/folder").json()["items"] if i["category"] == "file"]
    assert {"maska.png", "navod.pdf"} <= {i["title"] for i in files}
