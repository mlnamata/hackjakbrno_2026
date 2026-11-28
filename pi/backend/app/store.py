"""SQLite pro stav aplikace (ne klinická data): kiosk tokeny, outbox FHIR zápisů, doručenky NIS, nastavení."""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.config import get_settings

_lock = threading.Lock()
_SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kiosk_sessions (
  token TEXT PRIMARY KEY, patient_id TEXT NOT NULL, created_at TEXT NOT NULL,
  expires_at TEXT, used_at TEXT
);
CREATE TABLE IF NOT EXISTS kiosk_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL, patient_id TEXT NOT NULL, submitted_at TEXT NOT NULL,
  device TEXT, ess_total INTEGER, label TEXT, bmi REAL, stored TEXT
);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, kind TEXT NOT NULL,
  payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', error TEXT
);
CREATE TABLE IF NOT EXISTS app_tokens (
  token TEXT PRIMARY KEY, patient_id TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS imports (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, created_at TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS alert_acks (
  alert_id TEXT PRIMARY KEY, acked_at TEXT NOT NULL, note TEXT
);
CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, nis TEXT NOT NULL,
  patient_id TEXT, content_type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL
);
"""


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def connect() -> sqlite3.Connection:
    path = get_settings().db_path
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.executescript(_SCHEMA)
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(kiosk_sessions)")}
    if "device" not in cols:  # migrace: štítek tabletu/pobočky
        conn.execute("ALTER TABLE kiosk_sessions ADD COLUMN device TEXT")
    return conn


def get_setting(key: str, default: str | None = None) -> str | None:
    with _lock, connect() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row["value"] if row else default


def set_setting(key: str, value: str) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                     (key, value))


def add_outbox(kind: str, payload: Any, error: str | None = None) -> int:
    with _lock, connect() as conn:
        cur = conn.execute("INSERT INTO outbox(created_at,kind,payload,error) VALUES(?,?,?,?)",
                           (_now(), kind, json.dumps(payload, ensure_ascii=False), error))
        return int(cur.lastrowid)


def pending_outbox(limit: int = 20) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT id, payload FROM outbox WHERE status='pending' ORDER BY id LIMIT ?",
                            (limit,)).fetchall()
        return [{"id": r["id"], "payload": json.loads(r["payload"])} for r in rows]


def mark_outbox(outbox_id: int, status: str, error: str | None = None) -> None:
    with _lock, connect() as conn:
        conn.execute("UPDATE outbox SET status=?, error=? WHERE id=?", (status, error, outbox_id))


def add_delivery(nis: str, patient_id: str | None, content_type: str, payload: str, status: str) -> int:
    with _lock, connect() as conn:
        cur = conn.execute(
            "INSERT INTO deliveries(created_at,nis,patient_id,content_type,payload,status) VALUES(?,?,?,?,?,?)",
            (_now(), nis, patient_id, content_type, payload, status))
        return int(cur.lastrowid)


def list_deliveries(nis: str, limit: int = 20) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT * FROM deliveries WHERE nis=? ORDER BY id DESC LIMIT ?", (nis, limit)).fetchall()
        return [dict(r) for r in rows]


def ack_alert(alert_id: str, note: str | None) -> str:
    at = _now()
    with _lock, connect() as conn:
        conn.execute("INSERT INTO alert_acks(alert_id,acked_at,note) VALUES(?,?,?) "
                     "ON CONFLICT(alert_id) DO UPDATE SET acked_at=excluded.acked_at, note=excluded.note",
                     (alert_id, at, note))
    return at


def alert_acks() -> dict[str, dict]:
    with _lock, connect() as conn:
        return {r["alert_id"]: dict(r) for r in conn.execute("SELECT * FROM alert_acks").fetchall()}


def create_kiosk_session(token: str, patient_id: str, expires_at: str, device: str | None = None) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO kiosk_sessions(token,patient_id,created_at,expires_at,device) VALUES(?,?,?,?,?)",
                     (token, patient_id, _now(), expires_at, device))


def add_kiosk_submission(token: str, patient_id: str, ess_total: int, label: str, bmi: float | None,
                         stored: str) -> None:
    """Záznam o odeslaném dotazníku pro přehled sestry a lékaře (klinická data jsou ve FHIR)."""
    with _lock, connect() as conn:
        row = conn.execute("SELECT device FROM kiosk_sessions WHERE token=?", (token,)).fetchone()
        conn.execute("INSERT INTO kiosk_submissions(token,patient_id,submitted_at,device,ess_total,label,bmi,stored)"
                     " VALUES(?,?,?,?,?,?,?,?)",
                     (token, patient_id, _now(), row["device"] if row else None, ess_total, label, bmi, stored))


def list_kiosk_submissions(limit: int = 20) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT * FROM kiosk_submissions ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) for r in rows]


def get_kiosk_session(token: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM kiosk_sessions WHERE token=?", (token,)).fetchone()
        return dict(r) if r else None


def use_kiosk_session(token: str) -> bool:
    """Atomicky označí relaci jako použitou; False, když už použitá byla."""
    with _lock, connect() as conn:
        cur = conn.execute("UPDATE kiosk_sessions SET used_at=? WHERE token=? AND used_at IS NULL", (_now(), token))
        return cur.rowcount == 1


def create_app_token(token: str, patient_id: str) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO app_tokens(token,patient_id,created_at) VALUES(?,?,?)", (token, patient_id, _now()))


def app_token_patient(token: str) -> str | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT patient_id FROM app_tokens WHERE token=?", (token,)).fetchone()
        return r["patient_id"] if r else None


def save_import(import_id: str, kind: str, status: str, payload: dict) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO imports(id,created_at,kind,status,payload) VALUES(?,?,?,?,?) "
                     "ON CONFLICT(id) DO UPDATE SET status=excluded.status, payload=excluded.payload",
                     (import_id, _now(), kind, status, json.dumps(payload, ensure_ascii=False)))


def get_import(import_id: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT payload FROM imports WHERE id=?", (import_id,)).fetchone()
        return json.loads(r["payload"]) if r else None


def save_report(report: dict) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO reports(id,patient_id,created_at,payload) VALUES(?,?,?,?) "
                     "ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
                     (report["id"], report["patient_id"], _now(), json.dumps(report, ensure_ascii=False)))


def get_report(report_id: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT payload FROM reports WHERE id=?", (report_id,)).fetchone()
        return json.loads(r["payload"]) if r else None


def count_reports(prefix: str) -> int:
    with _lock, connect() as conn:
        return int(conn.execute("SELECT COUNT(*) FROM reports WHERE id LIKE ?", (prefix + "%",)).fetchone()[0])


def list_reports(patient_id: str) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT payload FROM reports WHERE patient_id=? ORDER BY created_at DESC", (patient_id,))
        return [json.loads(r["payload"]) for r in rows.fetchall()]
