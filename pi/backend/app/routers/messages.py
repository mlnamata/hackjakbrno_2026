"""Zprávy pacienta lékaři a sestře (docs/28 §F2): vlákna podle tématu, text a jedna fotka, odpověď personálu.

Pacient přes token aplikace (`/patient-app/{token}/threads…`), personál přes `/threads…`.
Odpověď personálu se pacientovi ukáže jako upozornění v aplikaci (kiosk._notifications).
Zprávy nejsou pro akutní stavy: pacientovi se vždy ukazuje „odpovídáme do 2 pracovních dnů, při zhoršení 155“.
Odesláno do FHIR jako `Communication` (při výpadku outbox).
"""

from __future__ import annotations

import re
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal

import httpx
from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app import store
from app.config import get_settings
from app.fhir.client import FhirClient, FhirError
from app.routers.kiosk import _app_view, _display

router = APIRouter(tags=["messages"])

Topic = Literal["maska", "pristroj", "termin", "vysetreni", "jine"]
TOPICS = {"maska": "Maska a pomůcky", "pristroj": "Přístroj a tlak", "termin": "Termín",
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


def _mirror(patient_id: str, author: str, text: str, msg_id: int) -> None:
    """FHIR Communication (pacient → ambulance nebo obráceně); FHIR nedostupný → outbox."""
    res = {"resourceType": "Communication", "id": f"{patient_id}-msg-{msg_id}", "status": "completed",
           "subject": {"reference": f"Patient/{patient_id}"}, "sent": datetime.now(UTC).isoformat(timespec="seconds"),
           "category": [{"text": "zpráva z pacientské aplikace" if author == "patient" else "odpověď ambulance"}],
           "payload": [{"contentString": text}]}
    client = FhirClient()
    try:
        client.transaction([res])
    except (FhirError, httpx.HTTPError) as e:
        store.add_outbox("fhir-transaction", [res], error=str(e)[:300])
    finally:
        client.close()


def _thread_out(t: dict, viewer: str) -> dict:
    return {"id": t["id"], "topic": t["topic"], "topic_label": TOPICS.get(t["topic"], t["topic"]),
            "status": t["status"],
            "status_label": STATUS.get(t["status"], t["status"]), "assigned_to": t.get("assigned_to"),
            "created_at": t["created_at"], "updated_at": t["updated_at"],
            "unread": t.get("unread_patient" if viewer == "patient" else "unread_staff", 0),
            "last": t.get("last")}


def _messages_out(t: dict, base: str) -> list[dict]:
    return [{"id": m["id"], "author": m["author"], "author_label": m["author_label"], "text": m["text"],
             "created_at": m["created_at"], "read_at": m["read_at"], "ai_suggested": bool(m["ai_suggested"]),
             "image_url": f"{base}/images/{m['id']}" if m["image"] else None} for m in t["messages"]]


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
    mid = store.add_message(tid, "patient", None, body.text.strip())
    _mirror(pid, "patient", body.text.strip(), mid)
    return my_thread(token, tid)


@router.get("/patient-app/{token}/threads/{thread_id}")
def my_thread(token: str, thread_id: int) -> dict:
    _, t = _my_thread(token, thread_id)
    store.mark_read(thread_id, "staff")
    t = store.get_thread(thread_id)
    base = f"/api/v1/patient-app/{token}/threads/{thread_id}"
    return {**_thread_out(t, "patient"), "messages": _messages_out(t, base)}


@router.post("/patient-app/{token}/threads/{thread_id}/messages")
def my_reply(token: str, thread_id: int, body: MessageIn) -> dict:
    pid, t = _my_thread(token, thread_id)
    if t["status"] == "closed":
        raise HTTPException(409, "thread_closed")
    mid = store.add_message(thread_id, "patient", None, body.text.strip())
    _mirror(pid, "patient", body.text.strip(), mid)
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
            "messages": _messages_out(t, f"/api/v1/threads/{thread_id}")}


class StaffReplyIn(MessageIn):
    author_label: str | None = Field(default=None, max_length=60)  # např. „Sestra“, „MUDr. Horáková“


@router.post("/threads/{thread_id}/messages")
def staff_reply(thread_id: int, body: StaffReplyIn) -> dict:
    t = store.get_thread(thread_id)
    if not t:
        raise HTTPException(404, "unknown_thread")
    mid = store.add_message(thread_id, "staff", body.author_label or "Spánková ambulance", body.text.strip(),
                            ai_suggested=body.ai_suggested)
    _mirror(t["patient_id"], "staff", body.text.strip(), mid)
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
