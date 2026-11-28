"""Soubory pacienta ve FHIR (#92): nahrání do složky a přílohy chatu, převod do FHIR a vytažení textu.

Každý soubor = FHIR `Binary` (originál, base64) + `DocumentReference` (kind patient-file), který na něj odkazuje
(`content[0].attachment.url = Binary/{id}`) a nese i vytažený text jako druhý attachment `text/plain`:
- PDF s textovou vrstvou: text stránek (pdfplumber),
- naskenované PDF a fotky: OCR tesseract (čeština) on-prem, je-li nainstalovaný,
- DOCX: text odstavců (bez knihoven, jen ZIP + XML),
- TXT, CSV, JSON, XML, HL7: text přímo.
Strojově vytažený text je jen pomůcka k vyhledání a čtení, ne potvrzený klinický údaj (AGENTS.md §3).
Rozpoznané exporty přístrojů (Nox, prismaTS, AirView, REDCap) se dají jedním klikem poslat do importu
(`import_kind`), kde je lékař zkontroluje a potvrdí. Typ souboru se určuje z obsahu, ne z přípony.
"""

from __future__ import annotations

import base64
import hashlib
import io
import re
import zipfile
from datetime import UTC, datetime
from xml.etree import ElementTree

from app import store
from app.fhir import codes as c
from app.fhir import records

MAX_BYTES = 8 * 1024 * 1024  # IRIS drží Binary v jednom resource; větší skeny ať jdou přes import
TEXT_INLINE_MAX = 200_000
PREVIEW = 600

KIND_LABEL = {
    "pdf": "PDF",
    "image": "Obrázek",
    "text": "Text",
    "docx": "Dokument Word",
    "csv": "Tabulka CSV",
    "json": "JSON",
    "xml": "XML",
    "hl7": "HL7 zpráva",
}
SOURCE_LABEL = {
    "upload": "nahráno personálem",
    "chat-patient": "příloha od pacienta",
    "chat-staff": "příloha od ambulance",
    "patient-app": "nahráno pacientem",
}


class FileRejected(ValueError):
    """Soubor nelze přijmout (code = důvod pro API)."""

    def __init__(self, code: str, status: int = 415):
        super().__init__(code)
        self.code, self.status = code, status


def sniff(name: str, data: bytes) -> tuple[str, str]:
    """(druh, MIME) podle obsahu. Neznámý binární obsah se odmítne."""
    head = data[:16]
    if head.startswith(b"%PDF-"):
        return "pdf", "application/pdf"
    if head.startswith(b"\x89PNG"):
        return "image", "image/png"
    if head.startswith(b"\xff\xd8\xff"):
        return "image", "image/jpeg"
    if head.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image", "image/webp"
    if head[4:12] in (b"ftypheic", b"ftypheix", b"ftypmif1"):
        return "image", "image/heic"
    if head.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if "word/document.xml" in z.namelist():
                    return "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        except zipfile.BadZipFile:
            pass
        raise FileRejected("unsupported_file")
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        try:
            text = data.decode("cp1250")  # české exporty (VoZP, starší NIS)
        except UnicodeDecodeError as e:
            raise FileRejected("unsupported_file") from e
    if "\x00" in text:
        raise FileRejected("unsupported_file")
    low, stripped = name.lower(), text.lstrip()
    if stripped.startswith("MSH|"):
        return "hl7", "text/plain"  # HL7 v2 (ORU/MDM z NIS)
    if stripped.startswith(("{", "[")):
        return "json", "application/json"
    if stripped.startswith("<"):
        return "xml", "application/xml"
    if low.endswith(".csv") or (text.count(";") + text.count(",") > 10 and "\n" in text):
        return "csv", "text/csv"
    return "text", "text/plain"


def _decode(data: bytes) -> str:
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("cp1250", errors="replace")


def _docx_text(data: bytes) -> str:
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        root = ElementTree.fromstring(z.read("word/document.xml"))
    paras = ["".join(t.text or "" for t in p.iter(f"{ns}t")) for p in root.iter(f"{ns}p")]
    return "\n".join(p for p in paras if p.strip())


def _pdf_text(data: bytes) -> tuple[str, str]:
    """(text, metoda). Textová vrstva, jinak OCR (sken), jinak prázdné."""
    import pdfplumber

    with pdfplumber.open(io.BytesIO(data)) as pdf:
        text = "\n\n".join((p.extract_text() or "") for p in pdf.pages[:50]).strip()
    if len(text) >= 40:
        return text, "pdf-text"
    from app.importers import ocr

    t = ocr.pdf_text(data, max_pages=10)
    return ((t or "").strip(), "ocr") if t else ("", "none")


def _image_text(data: bytes) -> tuple[str, str]:
    from app.importers import ocr

    if not ocr.available():
        return "", "none"
    try:
        import pytesseract
        from PIL import Image

        return pytesseract.image_to_string(Image.open(io.BytesIO(data)), lang="ces").strip(), "ocr"
    except Exception:  # noqa: BLE001 - poškozená fotka nebo HEIC bez podpory: soubor se uloží bez textu
        return "", "none"


def extract_text(kind: str, data: bytes) -> tuple[str, str]:
    """Vytažený text a metoda (pdf-text | ocr | docx | plain | none)."""
    try:
        if kind == "pdf":
            return _pdf_text(data)
        if kind == "image":
            return _image_text(data)
        if kind == "docx":
            return _docx_text(data), "docx"
        return _decode(data), "plain"
    except Exception:  # noqa: BLE001 - převod textu nesmí zabránit uložení originálu
        return "", "none"


# Rozpoznání exportů přístrojů a evidencí pro strukturovaný import (app/services/imports.py)
_IMPORT_HINTS: list[tuple[str, re.Pattern]] = [
    ("nox", re.compile(r"Noxturnal|Nox T3|Nox A1|polygrafi|polysomnografi|respira[cč]n[ií]ch? ud[aá]lost", re.I)),
    ("prismats", re.compile(r"prisma\s*(TS|CLOUD|SMART|SOFT)|L[öo]wenstein", re.I)),
    ("airview", re.compile(r"AirView|AirSense|ResMed", re.I)),
    ("redcap", re.compile(r"record_id|redcap_event_name", re.I)),
]


def import_kind(kind: str, name: str, text: str) -> str | None:
    """Druh importu, pokud soubor vypadá jako export, který umíme převést na strukturovaná data."""
    hay = f"{name}\n{text[:20000]}"
    for k, rx in _IMPORT_HINTS:
        if rx.search(hay):
            if k == "nox" and kind not in ("pdf", "text", "json"):
                continue
            return k
    return None


def _clean_name(name: str) -> str:
    base = name.replace("\\", "/").rsplit("/", 1)[-1].strip() or "soubor"
    return records.bmp(re.sub(r"[\x00-\x1f]", "", base))[:120]


def store_file(
    patient_id: str,
    name: str,
    data: bytes,
    source: str,
    author: str,
    thread_id: int | None = None,
    title: str | None = None,
) -> dict:
    """Uloží soubor do FHIR (Binary + DocumentReference) a vrátí řádek pro UI."""
    if not data:
        raise FileRejected("empty_file", 422)
    if len(data) > MAX_BYTES:
        raise FileRejected("file_too_large", 413)
    kind, mime = sniff(name, data)
    text, method = extract_text(kind, data)
    text = records.bmp(text.replace("\x00", "")) if text else ""
    n, now = store.next_seq("patient-file"), datetime.now(UTC).isoformat(timespec="seconds")
    fid = records.fid(patient_id, "file", n)
    name = _clean_name(name)
    sha1 = hashlib.sha1(data).digest()  # noqa: S324 - FHIR attachment.hash je SHA-1 (integrita, ne bezpečnost)
    row = {
        "id": fid,
        "patient_id": patient_id,
        "name": name,
        "title": records.bmp(title or name)[:200],
        "kind": kind,
        "kind_label": KIND_LABEL.get(kind, kind),
        "content_type": mime,
        "size": len(data),
        "source": source,
        "source_label": SOURCE_LABEL.get(source, source),
        "author": records.bmp(author)[:80],
        "thread_id": thread_id,
        "created_at": now,
        "text_method": method,
        "text_chars": len(text),
        "text_preview": text[:PREVIEW],
        "import_kind": import_kind(kind, name, text),
    }
    binary = {
        "resourceType": "Binary",
        "id": fid,
        "contentType": mime,
        "securityContext": {"reference": f"Patient/{patient_id}"},
        "data": base64.b64encode(data).decode(),
    }
    content = [
        {
            "attachment": {
                "contentType": mime,
                "url": f"Binary/{fid}",
                "title": name,
                "size": len(data),
                "hash": base64.b64encode(sha1).decode(),
                "creation": now,
            }
        }
    ]
    resources = [binary]
    if text:
        if len(text.encode()) <= TEXT_INLINE_MAX:
            content.append(
                {
                    "attachment": {
                        "contentType": "text/plain; charset=utf-8",
                        "language": "cs",
                        "title": f"Vytažený text ({method})",
                        "data": base64.b64encode(text.encode()).decode(),
                    }
                }
            )
        else:
            tid = records.fid(patient_id, "file", n, "text")
            resources.append(
                {
                    "resourceType": "Binary",
                    "id": tid,
                    "contentType": "text/plain; charset=utf-8",
                    "securityContext": {"reference": f"Patient/{patient_id}"},
                    "data": base64.b64encode(text.encode()).decode(),
                }
            )
            content.append(
                {
                    "attachment": {
                        "contentType": "text/plain; charset=utf-8",
                        "language": "cs",
                        "title": f"Vytažený text ({method})",
                        "url": f"Binary/{tid}",
                    }
                }
            )
    doc = {
        "resourceType": "DocumentReference",
        "id": fid,
        "status": "current",
        "date": now,
        "type": {"text": row["kind_label"]},
        "category": [{"text": row["source_label"]}],
        "subject": {"reference": f"Patient/{patient_id}"},
        "author": [{"display": row["author"]}],
        "description": row["title"],
        "content": content,
        "meta": {"tag": [{"system": f"{c.BASE}/tag", "code": "patient-file"}]},
    }
    if thread_id is not None:
        doc["context"] = {"related": [{"reference": f"Task/thread-{thread_id}"}]}
    if method == "ocr":  # strojově vytažený text: označit (AGENTS §3, jako výstup AI)
        doc["meta"]["security"] = [
            {"system": "http://terminology.hl7.org/CodeSystem/v3-ObservationValue", "code": "AIAST"}
        ]
    records.save(*resources, records.tag(doc, "patient-file", row))
    return row


def list_files(patient_id: str) -> list[dict]:
    return sorted(
        records.rows("DocumentReference", "patient-file", patient_id), key=lambda r: r["created_at"], reverse=True
    )


def get_row(patient_id: str, file_id: str) -> dict | None:
    row = records.get_row("DocumentReference", file_id)
    return row if row and row.get("patient_id") == patient_id else None


def get_bytes(patient_id: str, file_id: str) -> tuple[dict, bytes] | None:
    row = get_row(patient_id, file_id)
    if not row:
        return None
    b = records.get("Binary", file_id)
    if not b or "data" not in b:
        return None
    return row, base64.b64decode(b["data"])


def get_text(patient_id: str, file_id: str) -> str | None:
    row = get_row(patient_id, file_id)
    if not row:
        return None
    doc = records.get("DocumentReference", file_id) or {}
    for ct in doc.get("content", [])[1:]:
        a = ct.get("attachment", {})
        if "data" in a:
            return base64.b64decode(a["data"]).decode("utf-8", errors="replace")
        if a.get("url", "").startswith("Binary/"):
            b = records.get("Binary", a["url"].split("/", 1)[1]) or {}
            return base64.b64decode(b.get("data", "")).decode("utf-8", errors="replace")
    return ""


def fhir_view(patient_id: str, file_id: str) -> dict | None:
    """DocumentReference souboru (bez interního řádku aplikace), jak leží ve FHIR."""
    if not get_row(patient_id, file_id):
        return None
    doc = dict(records.get("DocumentReference", file_id) or {})
    doc["extension"] = [e for e in doc.get("extension", []) if e.get("url") != records.EXT_URL]
    if not doc["extension"]:
        doc.pop("extension")
    return doc
