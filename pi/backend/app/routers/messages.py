"""Zprávy pacienta lékaři a sestře (docs/28 §F2): vlákna podle tématu, text a jedna fotka, odpověď personálu.

Pacient přes token aplikace (`/patient-app/{token}/threads…`), personál přes `/threads…`.
Konverzaci může začít i lékař nebo sestra (`POST /threads`), např. když od pacienta potřebuje fotku nebo zprávu.
Odpověď personálu se pacientovi ukáže jako upozornění v aplikaci (kiosk._notifications).
Zprávy nejsou pro akutní stavy: pacientovi se vždy ukazuje „odpovídáme do 2 pracovních dnů, při zhoršení 155“.
Vlákno je ve FHIR `Task`, zpráva `Communication` (store.py); při výpadku FHIR 503.
"""

from __future__ import annotations

import re
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal

import httpx
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from app import store
from app.ai import draft
from app.config import get_settings
from app.routers.kiosk import _app_view, _display
from app.services import datastore, patient_files
from app.services import email as mail

router = APIRouter(tags=["messages"])

Topic = Literal["maska", "pristroj", "termin", "vysetreni", "jine"]
StaffTopic = Literal["zadost", "maska", "pristroj", "termin", "vysetreni", "jine"]
TOPICS = {"zadost": "Žádost ambulance", "maska": "Maska a pomůcky", "pristroj": "Přístroj a tlak", "termin": "Termín",
          "vysetreni": "Vyšetření a výsledky", "jine": "Jiné"}
STATUS = {"open": "čeká na odpověď", "answered": "odpovězeno", "closed": "uzavřeno"}
MAX_THREADS_PER_DAY = 10
MAX_IMAGE = 2 * 1024 * 1024
IMAGE_TYPES = {b"\x89PNG": ("png", "image/png"), b"\xff\xd8\xff": ("jpg", "image/jpeg"),
               b"RIFF": ("webp", "image/webp")}


def _images_dir() -> Path:
    db = get_settings().db_path
    d = (Path(tempfile.gettempdir()) if db == ":memory:" else Path(db).parent) / "message-images"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _thread_out(t: dict, viewer: str) -> dict:
    staff_waits = viewer == "staff" and t["status"] == "answered"  # personál čeká na odpověď pacienta
    label = "čeká na pacienta" if staff_waits else STATUS.get(t["status"], t["status"])
    return {"id": t["id"], "topic": t["topic"], "topic_label": TOPICS.get(t["topic"], t["topic"]),
            "status": t["status"], "status_label": label, "assigned_to": t.get("assigned_to"),
            "created_at": t["created_at"], "updated_at": t["updated_at"],
            "unread": t.get("unread_patient" if viewer == "patient" else "unread_staff", 0),
            "last": t.get("last")}


FILE_PREFIX = "file:"  # příloha zprávy: pole `image` nese „file:{id DocumentReference}“ (soubor je ve FHIR, #92)


def _attachment(t: dict, m: dict, files_base: str) -> dict | None:
    ref = m.get("image") or ""
    if not ref.startswith(FILE_PREFIX):
        return None
    row = patient_files.get_row(t["patient_id"], ref[len(FILE_PREFIX):])
    if not row:
        return {"id": ref[len(FILE_PREFIX):], "name": "příloha", "missing": True}
    return {"id": row["id"], "name": row["name"], "content_type": row["content_type"], "size": row["size"],
            "kind": row["kind"], "kind_label": row["kind_label"], "url": f"{files_base}/{row['id']}",
            "fhir": f"DocumentReference/{row['id']}", "text_method": row.get("text_method"),
            "text_chars": row.get("text_chars", 0), "import_kind": row.get("import_kind")}


def _messages_out(t: dict, base: str, files_base: str | None = None) -> list[dict]:
    files_base = files_base or f"{base}/files"
    out = []
    for m in t["messages"]:
        att = _attachment(t, m, files_base)
        out.append({"id": m["id"], "author": m["author"], "author_label": m["author_label"], "text": m["text"],
                    "created_at": m["created_at"], "read_at": m["read_at"], "ai_suggested": bool(m["ai_suggested"]),
                    "image_url": f"{base}/images/{m['id']}" if m["image"] and not att else
                    (att["url"] if att and att.get("kind") == "image" else None),
                    "attachment": att})
    return out


async def _attach(t: dict, file: UploadFile, author: str, author_name: str, caption: str | None) -> dict:
    """Uloží přílohu do FHIR (Binary + DocumentReference navázaný na vlákno) a vrátí řádek souboru."""
    data = await file.read(patient_files.MAX_BYTES + 1)
    try:
        row = patient_files.store_file(t["patient_id"], file.filename or "příloha", data,
                                       "chat-patient" if author == "patient" else "chat-staff", author_name,
                                       thread_id=t["id"])
    except patient_files.FileRejected as e:
        raise HTTPException(e.status, e.code) from e
    text = (caption or "").strip()[:2000] or f"Příloha: {row['name']}"
    store.add_message(t["id"], author, None if author == "patient" else author_name, text, FILE_PREFIX + row["id"])
    return row


def _file_response(t: dict, file_id: str) -> Response:
    got = patient_files.get_bytes(t["patient_id"], file_id)
    if not got or got[0].get("thread_id") != t["id"]:
        raise HTTPException(404, "file_not_found")  # jen přílohy tohoto vlákna
    row, data = got
    from urllib.parse import quote

    return Response(data, media_type=row["content_type"], headers={
        "content-disposition": f"inline; filename*=UTF-8''{quote(row['name'])}",
        "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff"})


async def _save_image(file: UploadFile) -> str:
    data = await file.read(MAX_IMAGE + 1)
    if len(data) > MAX_IMAGE:
        raise HTTPException(413, "image_too_large")
    kind = next((v for magic, v in IMAGE_TYPES.items() if data.startswith(magic)), None)
    if not kind or (kind[0] == "webp" and data[8:12] != b"WEBP"):
        raise HTTPException(415, "unsupported_image")
    name = f"{datetime.now(UTC):%Y%m%d%H%M%S%f}.{kind[0]}"
    (_images_dir() / name).write_bytes(data)
    return name


def _image(t: dict, msg_id: int) -> FileResponse:
    m = next((x for x in t["messages"] if x["id"] == msg_id and x["image"]), None)
    if not m or not re.fullmatch(r"[0-9]+\.(png|jpg|webp)", m["image"]):
        raise HTTPException(404, "no_image")
    media = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}[m["image"].rsplit(".", 1)[1]]
    return FileResponse(_images_dir() / m["image"], media_type=media,
                        headers={"cache-control": "private, max-age=86400"})


# --- pacient

class NewThreadIn(BaseModel):
    topic: Topic
    text: str = Field(min_length=1, max_length=2000)


class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    ai_suggested: bool = False  # personál: odpověď vznikla z AI návrhu (odesílá vždy člověk)


def _my_thread(token: str, thread_id: int) -> tuple[str, dict]:
    pid = _app_view(token).id
    t = store.get_thread(thread_id)
    if not t or t["patient_id"] != pid:
        raise HTTPException(404, "unknown_thread")  # cizí vlákno = jako by neexistovalo
    return pid, t


@router.get("/patient-app/{token}/threads")
def my_threads(token: str) -> list[dict]:
    return [_thread_out(t, "patient") for t in store.list_threads(_app_view(token).id)]


@router.post("/patient-app/{token}/threads")
def new_thread(token: str, body: NewThreadIn) -> dict:
    pid = _app_view(token).id
    if not body.text.strip():
        raise HTTPException(422, "empty_text")
    since = (datetime.now(UTC) - timedelta(hours=24)).isoformat(timespec="seconds")
    if store.threads_created_since(pid, since) >= MAX_THREADS_PER_DAY:
        raise HTTPException(429, "too_many_threads")
    tid = store.create_thread(pid, body.topic)
    store.add_message(tid, "patient", None, body.text.strip())
    return my_thread(token, tid)


@router.get("/patient-app/{token}/threads/{thread_id}")
def my_thread(token: str, thread_id: int) -> dict:
    _, t = _my_thread(token, thread_id)
    store.mark_read(thread_id, "staff")
    t = store.get_thread(thread_id)
    base = f"/api/v1/patient-app/{token}/threads/{thread_id}"
    return {**_thread_out(t, "patient"), "messages": _messages_out(t, base)}


@router.post("/patient-app/{token}/threads/{thread_id}/attachment")
async def my_attachment(token: str, thread_id: int, file: UploadFile = File(...),
                        text: str | None = Form(None)) -> dict:
    """Pacient přiloží soubor (fotka, PDF, sken, dokument). Uloží se do FHIR a ukáže se personálu ve složce."""
    _, t = _my_thread(token, thread_id)
    if t["status"] == "closed":
        raise HTTPException(409, "thread_closed")
    await _attach(t, file, "patient", "pacient", text)
    return my_thread(token, thread_id)


@router.get("/patient-app/{token}/threads/{thread_id}/files/{file_id}")
def my_thread_file(token: str, thread_id: int, file_id: str) -> Response:
    return _file_response(_my_thread(token, thread_id)[1], file_id)


@router.post("/patient-app/{token}/threads/{thread_id}/messages")
def my_reply(token: str, thread_id: int, body: MessageIn) -> dict:
    _, t = _my_thread(token, thread_id)
    if t["status"] == "closed":
        raise HTTPException(409, "thread_closed")
    store.add_message(thread_id, "patient", None, body.text.strip())
    return my_thread(token, thread_id)


@router.post("/patient-app/{token}/threads/{thread_id}/image")
async def my_image(token: str, thread_id: int, file: UploadFile = File(...)) -> dict:
    _, t = _my_thread(token, thread_id)
    if t["status"] == "closed":
        raise HTTPException(409, "thread_closed")
    store.add_message(thread_id, "patient", None, "Fotka", await _save_image(file))
    return my_thread(token, thread_id)


@router.get("/patient-app/{token}/threads/{thread_id}/images/{msg_id}")
def my_thread_image(token: str, thread_id: int, msg_id: int) -> FileResponse:
    return _image(_my_thread(token, thread_id)[1], msg_id)


# --- personál

@router.get("/threads/unread-count")
def unread_count() -> dict:
    return {"open": len(store.list_threads(statuses=("open",)))}


@router.get("/threads")
def staff_threads(status: Literal["active", "open", "answered", "closed", "all"] = "active",
                  patient_id: str | None = None) -> list[dict]:
    statuses = {"active": ("open", "answered"), "all": None}.get(status, (status,))
    return [{**_thread_out(t, "staff"), "patient_id": t["patient_id"], "patient_display": _display(t["patient_id"])}
            for t in store.list_threads(patient_id, statuses)]


@router.get("/threads/{thread_id}")
def staff_thread(thread_id: int) -> dict:
    t = store.get_thread(thread_id)
    if not t:
        raise HTTPException(404, "unknown_thread")
    store.mark_read(thread_id, "patient")
    t = store.get_thread(thread_id)
    return {**_thread_out(t, "staff"), "patient_id": t["patient_id"], "patient_display": _display(t["patient_id"]),
            "messages": _messages_out(t, f"/api/v1/threads/{thread_id}", f"/api/v1/patients/{t['patient_id']}/files")}


class StaffThreadIn(BaseModel):
    patient_id: str = Field(pattern=r"^S\d{3,4}$")
    topic: StaffTopic = "zadost"
    text: str = Field(min_length=1, max_length=2000)
    author_label: str | None = Field(default=None, max_length=60)


@router.post("/threads", status_code=201)
def staff_new_thread(body: StaffThreadIn) -> dict:
    """Lékař nebo sestra začne konverzaci (žádost o fotku, zprávu, údaj). Pacient ji uvidí jako upozornění."""
    if not body.text.strip():
        raise HTTPException(422, "empty_text")
    if body.patient_id not in datastore.snapshot():
        raise HTTPException(404, "patient_not_found")
    tid = store.create_thread(body.patient_id, body.topic)
    store.add_message(tid, "staff", body.author_label or "Spánková ambulance", body.text.strip())
    mail.notify(body.patient_id, "message")
    return staff_thread(tid)


class StaffReplyIn(MessageIn):
    author_label: str | None = Field(default=None, max_length=60)  # např. „Sestra“, „MUDr. Horáková“


@router.post("/threads/{thread_id}/messages")
def staff_reply(thread_id: int, body: StaffReplyIn) -> dict:
    t = store.get_thread(thread_id)
    if not t:
        raise HTTPException(404, "unknown_thread")
    store.add_message(thread_id, "staff", body.author_label or "Spánková ambulance", body.text.strip(),
                      ai_suggested=body.ai_suggested)
    mail.notify(t["patient_id"], "message")
    return staff_thread(thread_id)


@router.post("/threads/{thread_id}/suggest")
def suggest_reply(thread_id: int) -> dict:
    """AI návrh odpovědi (docs/28 §F2). Nic se neukládá: text odešle až člověk (`ai_suggested: true` při odeslání).

    Do modelu jde jen pseudonym `display` a texty zpráv vlákna, žádné identifikační údaje pacienta.
    """
    t = store.get_thread(thread_id)
    if not t:
        raise HTTPException(404, "unknown_thread")
    try:
        text = draft.suggest_reply(_display(t["patient_id"]), TOPICS.get(t["topic"], t["topic"]), t["messages"])
    except (httpx.HTTPError, KeyError, IndexError) as e:
        raise HTTPException(502, "ai_failed") from e
    if not text:
        raise HTTPException(503, "ai_unavailable")
    return {"text": text[:2000], "ai": True}


@router.post("/threads/{thread_id}/attachment")
async def staff_attachment(thread_id: int, file: UploadFile = File(...), text: str | None = Form(None),
                           author_label: str | None = Form(None)) -> dict:
    """Lékař nebo sestra pošle pacientovi soubor (např. návod k masce v PDF, zprávu, fotku)."""
    t = store.get_thread(thread_id)
    if not t:
        raise HTTPException(404, "unknown_thread")
    await _attach(t, file, "staff", (author_label or "Spánková ambulance")[:60], text)
    return staff_thread(thread_id)


class AssignIn(BaseModel):
    assigned_to: str = Field(min_length=1, max_length=60)


@router.post("/threads/{thread_id}/assign")
def assign(thread_id: int, body: AssignIn) -> dict:
    if not store.set_thread(thread_id, assigned_to=body.assigned_to):
        raise HTTPException(404, "unknown_thread")
    return staff_thread(thread_id)


@router.post("/threads/{thread_id}/close")
def close(thread_id: int) -> dict:
    if not store.set_thread(thread_id, status="closed"):
        raise HTTPException(404, "unknown_thread")
    return staff_thread(thread_id)


@router.get("/threads/{thread_id}/images/{msg_id}")
def staff_image(thread_id: int, msg_id: int) -> FileResponse:
    t = store.get_thread(thread_id)
    if not t:
        raise HTTPException(404, "unknown_thread")
    return _image(t, msg_id)
