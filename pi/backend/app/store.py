"""SQLite pro stav aplikace (ne klinická data): kiosk tokeny, outbox FHIR zápisů, doručenky NIS, nastavení."""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from app.config import get_settings

_lock = threading.Lock()
_initialized_paths: set[str] = set()
_SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kiosk_sessions (
  token TEXT PRIMARY KEY, patient_id TEXT NOT NULL, created_at TEXT NOT NULL,
  expires_at TEXT, used_at TEXT
);
CREATE TABLE IF NOT EXISTS kiosk_tablets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, last_seen TEXT NOT NULL,
  pending_token TEXT, pending_at TEXT
);
CREATE TABLE IF NOT EXISTS visit_confirmations (
  appt_id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, start TEXT NOT NULL, sent_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', reply_text TEXT, replied_at TEXT
);
CREATE TABLE IF NOT EXISTS patient_documents (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, title TEXT NOT NULL, doc_date TEXT NOT NULL, text TEXT NOT NULL,
  signed_by TEXT, stored TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS staff_accounts (
  username TEXT PRIMARY KEY, label TEXT NOT NULL, role TEXT NOT NULL, pw_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT, payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS component_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  components TEXT NOT NULL, note TEXT, status TEXT NOT NULL DEFAULT 'open'
);
CREATE TABLE IF NOT EXISTS patient_diary (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT NOT NULL, created_at TEXT NOT NULL, kind TEXT NOT NULL,
  date_from TEXT NOT NULL, date_to TEXT, note TEXT
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY, category TEXT NOT NULL, name TEXT NOT NULL, manufacturer TEXT, sizes TEXT NOT NULL,
  note TEXT, image TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prescriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT NOT NULL, created_at TEXT NOT NULL, items TEXT NOT NULL,
  note TEXT, request_id INTEGER
);
CREATE TABLE IF NOT EXISTS sick_extensions (
  diary_id INTEGER PRIMARY KEY, until TEXT NOT NULL, by_role TEXT, note TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS patient_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  note_date TEXT NOT NULL, text TEXT NOT NULL, shared INTEGER NOT NULL DEFAULT 0, for_visit INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS message_threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT NOT NULL, topic TEXT NOT NULL, status TEXT NOT NULL,
  assigned_to TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id INTEGER NOT NULL, author TEXT NOT NULL, author_label TEXT,
  text TEXT NOT NULL, image TEXT, created_at TEXT NOT NULL, read_at TEXT, ai_suggested INTEGER NOT NULL DEFAULT 0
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
CREATE TABLE IF NOT EXISTS psg_protocols (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, measured_on TEXT NOT NULL, created_at TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, minutes INTEGER NOT NULL,
  kind TEXT NOT NULL, resource TEXT NOT NULL, note TEXT, status TEXT NOT NULL DEFAULT 'booked',
  created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appointments_start ON appointments(start);
CREATE TABLE IF NOT EXISTS epoukaz (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  issued_at TEXT, number TEXT, state TEXT NOT NULL, approval TEXT, changed INTEGER NOT NULL DEFAULT 0,
  order_id TEXT, created_by TEXT, payload TEXT NOT NULL, history TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_epoukaz_patient ON epoukaz(patient_id);
CREATE TABLE IF NOT EXISTS precheck_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT NOT NULL, submitted_at TEXT NOT NULL,
  visit_date TEXT, payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS patient_attrs (
  patient_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (patient_id, key)
);
CREATE TABLE IF NOT EXISTS intake_patients (
  rc_hash TEXT PRIMARY KEY, patient_id TEXT NOT NULL, created_at TEXT NOT NULL, source TEXT
);
CREATE TABLE IF NOT EXISTS patient_contacts (
  patient_id TEXT PRIMARY KEY, phone TEXT NOT NULL, consent_at TEXT NOT NULL, consent_by TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notification_log (
  patient_id TEXT NOT NULL, stage TEXT NOT NULL, episode TEXT NOT NULL, created_at TEXT NOT NULL, detail TEXT,
  PRIMARY KEY (patient_id, stage, episode)
);
CREATE TABLE IF NOT EXISTS staff_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, patient_id TEXT, kind TEXT NOT NULL,
  severity TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, read_at TEXT
);
CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, nis TEXT NOT NULL,
  patient_id TEXT, content_type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL
);
"""


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    path = get_settings().db_path
    resolved = str(Path(path).resolve()) if path != ":memory:" else path
    if path != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=5.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        if resolved not in _initialized_paths or path == ":memory:":
            if path != ":memory:":
                conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA busy_timeout=5000")
            conn.executescript(_SCHEMA)
            acc_cols = {r["name"] for r in conn.execute("PRAGMA table_info(staff_accounts)")}
            if "must_change" not in acc_cols:  # migrace: vynucená změna hesla při prvním přihlášení (#71)
                conn.execute("ALTER TABLE staff_accounts ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0")
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(kiosk_sessions)")}
            if "device" not in cols:  # migrace: štítek tabletu/pobočky (C3)
                conn.execute("ALTER TABLE kiosk_sessions ADD COLUMN device TEXT")
            tab_cols = {r["name"] for r in conn.execute("PRAGMA table_info(kiosk_tablets)")}
            for col in ("current_token TEXT", "current_patient TEXT", "state TEXT", "state_at TEXT",
                        "last_total INTEGER"):  # migrace: stav tabletu v reálném čase (#65)
                if col.split()[0] not in tab_cols:
                    conn.execute(f"ALTER TABLE kiosk_tablets ADD COLUMN {col}")
            req_cols = {r["name"] for r in conn.execute("PRAGMA table_info(component_requests)")}
            if "status_reason" not in req_cols:  # migrace: důvod u „Nelze vyřídit“ (#69)
                conn.execute("ALTER TABLE component_requests ADD COLUMN status_reason TEXT")
            if "details" not in req_cols:  # migrace: „stejné jako minule“ / jiná velikost u každé položky
                conn.execute("ALTER TABLE component_requests ADD COLUMN details TEXT")
            if path != ":memory:":
                _initialized_paths.add(resolved)
        with conn:
            yield conn
    finally:
        conn.close()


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
                         stored: str, device: str | None = None) -> None:
    """Záznam o odeslaném dotazníku pro přehled sestry a lékaře (klinická data jsou ve FHIR)."""
    with _lock, connect() as conn:
        row = conn.execute("SELECT device FROM kiosk_sessions WHERE token=?", (token,)).fetchone()
        conn.execute("INSERT INTO kiosk_submissions(token,patient_id,submitted_at,device,ess_total,label,bmi,stored)"
                     " VALUES(?,?,?,?,?,?,?,?)",
                     (token, patient_id, _now(), device or (row["device"] if row else None), ess_total, label, bmi,
                      stored))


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


# --- kontakty pacientů (souhlas se SMS) a upozornění

def set_contact(patient_id: str, phone: str, consent_by: str | None = None) -> None:
    with _lock, connect() as conn:
        now = _now()
        conn.execute("INSERT INTO patient_contacts(patient_id,phone,consent_at,consent_by,updated_at) VALUES(?,?,?,?,?)"
                     " ON CONFLICT(patient_id) DO UPDATE SET phone=excluded.phone, consent_at=excluded.consent_at,"
                     " consent_by=excluded.consent_by, updated_at=excluded.updated_at",
                     (patient_id, phone, now, consent_by, now))


def get_contact(patient_id: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM patient_contacts WHERE patient_id=?", (patient_id,)).fetchone()
        return dict(r) if r else None


def delete_contact(patient_id: str) -> bool:
    """Odvolání souhlasu: telefon se maže, další SMS se neposílají."""
    with _lock, connect() as conn:
        return conn.execute("DELETE FROM patient_contacts WHERE patient_id=?", (patient_id,)).rowcount > 0


def notification_sent(patient_id: str, stage: str, episode: str) -> bool:
    with _lock, connect() as conn:
        return conn.execute("SELECT 1 FROM notification_log WHERE patient_id=? AND stage=? AND episode=?",
                            (patient_id, stage, episode)).fetchone() is not None


def notification_episodes(patient_id: str, stage: str) -> dict[str, str]:
    """Epizoda → čas odeslání pro daný krok (např. kola průběžného dotazníku)."""
    with _lock, connect() as conn:
        rows = conn.execute("SELECT episode, created_at FROM notification_log WHERE patient_id=? AND stage=?",
                            (patient_id, stage)).fetchall()
    return {r["episode"]: r["created_at"] for r in rows}


def log_notification(patient_id: str, stage: str, episode: str, detail: str | None = None) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT OR IGNORE INTO notification_log(patient_id,stage,episode,created_at,detail)"
                     " VALUES(?,?,?,?,?)", (patient_id, stage, episode, _now(), detail))


def add_staff_message(patient_id: str | None, kind: str, severity: str, title: str, text: str) -> int:
    with _lock, connect() as conn:
        cur = conn.execute("INSERT INTO staff_messages(created_at,patient_id,kind,severity,title,text)"
                           " VALUES(?,?,?,?,?,?)", (_now(), patient_id, kind, severity, title, text))
        return int(cur.lastrowid or 0)


def list_staff_messages(unread_only: bool = False, limit: int = 50) -> list[dict]:
    with _lock, connect() as conn:
        where = " WHERE read_at IS NULL" if unread_only else ""
        q = f"SELECT * FROM staff_messages{where} ORDER BY id DESC LIMIT ?"
        return [dict(r) for r in conn.execute(q, (limit,)).fetchall()]


def mark_staff_message_read(message_id: int) -> bool:
    with _lock, connect() as conn:
        return conn.execute("UPDATE staff_messages SET read_at=? WHERE id=? AND read_at IS NULL",
                            (_now(), message_id)).rowcount == 1


# --- příjem pacienta z NIS (rc_hash = SHA-256 RČ, samotné RČ se v lokální DB neukládá)

def get_intake(rc_hash: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM intake_patients WHERE rc_hash=?", (rc_hash,)).fetchone()
        return dict(r) if r else None


def add_intake(rc_hash: str, patient_id: str, source: str) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT OR IGNORE INTO intake_patients(rc_hash,patient_id,created_at,source) VALUES(?,?,?,?)",
                     (rc_hash, patient_id, _now(), source))


def intake_patient_ids() -> list[str]:
    with _lock, connect() as conn:
        return [r["patient_id"] for r in conn.execute("SELECT patient_id FROM intake_patients").fetchall()]


# --- doplňující atributy pacienta (např. řízení vozidla), mimo klinická data ve FHIR

def get_attr(patient_id: str, key: str) -> str | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT value FROM patient_attrs WHERE patient_id=? AND key=?", (patient_id, key)).fetchone()
        return r["value"] if r else None


def set_attr(patient_id: str, key: str, value: str | None) -> None:
    with _lock, connect() as conn:
        if value is None:
            conn.execute("DELETE FROM patient_attrs WHERE patient_id=? AND key=?", (patient_id, key))
        else:
            conn.execute("INSERT INTO patient_attrs(patient_id,key,value,updated_at) VALUES(?,?,?,?)"
                         " ON CONFLICT(patient_id,key) DO UPDATE SET value=excluded.value,"
                         " updated_at=excluded.updated_at",
                         (patient_id, key, value, _now()))


# --- předkontrolní dotazník (odpovědi pacienta před ambulantní kontrolou)

def add_precheck(patient_id: str, visit_date: str | None, payload: dict) -> int:
    import json as _json
    with _lock, connect() as conn:
        cur = conn.execute("INSERT INTO precheck_responses(patient_id,submitted_at,visit_date,payload) VALUES(?,?,?,?)",
                           (patient_id, _now(), visit_date, _json.dumps(payload, ensure_ascii=False)))
        return int(cur.lastrowid or 0)


def latest_precheck(patient_id: str, since_iso: str | None = None) -> dict | None:
    """Poslední odpovědi pacienta (volitelně jen novější než `since_iso`, ISO datum)."""
    import json as _json
    with _lock, connect() as conn:
        q = "SELECT * FROM precheck_responses WHERE patient_id=?" + (" AND submitted_at>=?" if since_iso else "")
        args = (patient_id, since_iso) if since_iso else (patient_id,)
        r = conn.execute(q + " ORDER BY id DESC LIMIT 1", args).fetchone()
        if not r:
            return None
        return {**dict(r), "payload": _json.loads(r["payload"])}


def list_prechecks(patient_id: str, limit: int = 20) -> list[dict]:
    """Všechny předkontrolní dotazníky pacienta (nejnovější první) pro složku pacienta."""
    with _lock, connect() as conn:
        rows = conn.execute("SELECT * FROM precheck_responses WHERE patient_id=? ORDER BY id DESC LIMIT ?",
                            (patient_id, limit)).fetchall()
    return [{**dict(r), "payload": json.loads(r["payload"])} for r in rows]


def app_token_info(patient_id: str) -> dict:
    """Platný odkaz pacienta do aplikace (vytvoří ho při prvním vydání). Jeden pacient = jeden platný odkaz."""
    token = get_or_create_app_token(patient_id)
    with _lock, connect() as conn:
        r = conn.execute("SELECT token, created_at FROM app_tokens WHERE token=?", (token,)).fetchone()
        return dict(r)


def rotate_app_token(patient_id: str) -> dict:
    """Ztracený telefon: všechny dosavadní odkazy pacienta přestanou platit, vydá se nový."""
    with _lock, connect() as conn:
        conn.execute("DELETE FROM app_tokens WHERE patient_id=?", (patient_id,))
    return app_token_info(patient_id)


def get_or_create_app_token(patient_id: str) -> str:
    import secrets as _secrets
    with _lock, connect() as conn:
        r = conn.execute("SELECT token FROM app_tokens WHERE patient_id=? ORDER BY created_at LIMIT 1",
                         (patient_id,)).fetchone()
        if r:
            return r["token"]
        token = _secrets.token_urlsafe(12)
        conn.execute("INSERT INTO app_tokens(token,patient_id,created_at) VALUES(?,?,?)", (token, patient_id, _now()))
        return token


# --- noční protokol spánkového technika

def add_psg_protocol(patient_id: str, measured_on: str, payload: dict) -> str:
    import json as _json
    prefix = f"{patient_id}-psgprot-{measured_on.replace('-', '')}-"
    with _lock, connect() as conn:
        n = conn.execute("SELECT COUNT(*) AS n FROM psg_protocols WHERE id LIKE ?", (prefix + "%",)).fetchone()["n"]
        pid = f"{prefix}{n + 1:02d}"
        conn.execute("INSERT INTO psg_protocols(id,patient_id,measured_on,created_at,payload) VALUES(?,?,?,?,?)",
                     (pid, patient_id, measured_on, _now(), _json.dumps(payload, ensure_ascii=False)))
        return pid


def get_psg_protocol(protocol_id: str) -> dict | None:
    import json as _json
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM psg_protocols WHERE id=?", (protocol_id,)).fetchone()
        return {**dict(r), "payload": _json.loads(r["payload"])} if r else None


def list_psg_protocols(patient_id: str) -> list[dict]:
    import json as _json
    with _lock, connect() as conn:
        rows = conn.execute("SELECT * FROM psg_protocols WHERE patient_id=? ORDER BY measured_on DESC, id DESC",
                            (patient_id,)).fetchall()
        return [{**dict(r), "payload": _json.loads(r["payload"])} for r in rows]


# --- registr tabletů („režim tablet“): tablet se pojmenuje a čeká, personál mu pošle dotazník

def register_tablet(tablet_id: str, name: str) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO kiosk_tablets(id,name,created_at,last_seen) VALUES(?,?,?,?) "
                     "ON CONFLICT(id) DO UPDATE SET name=excluded.name, last_seen=excluded.last_seen",
                     (tablet_id, name, _now(), _now()))


def list_tablets() -> list[dict]:
    with _lock, connect() as conn:
        return [dict(r) for r in conn.execute("SELECT * FROM kiosk_tablets ORDER BY name COLLATE NOCASE").fetchall()]


def get_tablet(tablet_id: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM kiosk_tablets WHERE id=?", (tablet_id,)).fetchone()
        return dict(r) if r else None


def poll_tablet(tablet_id: str) -> str | None:
    """Označí tablet jako živý a atomicky vydá (jednou) token čekající relace. None = tablet neznáme."""
    with _lock, connect() as conn:
        r = conn.execute("SELECT pending_token FROM kiosk_tablets WHERE id=?", (tablet_id,)).fetchone()
        if not r:
            return None
        conn.execute("UPDATE kiosk_tablets SET last_seen=?, pending_token=NULL, pending_at=NULL WHERE id=?",
                     (_now(), tablet_id))
        if r["pending_token"]:  # tablet si dotazník převzal: pacient vyplňuje
            conn.execute("UPDATE kiosk_tablets SET state='filling', state_at=? WHERE id=?", (_now(), tablet_id))
        return r["pending_token"] or ""


def assign_tablet(tablet_id: str, token: str, patient_id: str | None = None) -> None:
    with _lock, connect() as conn:
        conn.execute("UPDATE kiosk_tablets SET pending_token=?, pending_at=?, current_token=?, current_patient=?,"
                     " state='sent', state_at=?, last_total=NULL WHERE id=?",
                     (token, _now(), token, patient_id, _now(), tablet_id))


def tablet_session_done(token: str, total: int | None) -> None:
    """Pacient odeslal dotazník z tabletu: stav „hotovo“ u tabletu, který relaci dostal."""
    with _lock, connect() as conn:
        conn.execute("UPDATE kiosk_tablets SET state='done', state_at=?, last_total=? WHERE current_token=?",
                     (_now(), total, token))


def cancel_tablet_session(tablet_id: str) -> str | None:
    """Zruší omylem odeslaný dotazník: relace přestane platit (odpovědi už nepůjdou odeslat), tablet ji nepřevezme.
    Vrací zrušený token, nebo None, když nebylo co rušit."""
    with _lock, connect() as conn:
        r = conn.execute("SELECT current_token, state FROM kiosk_tablets WHERE id=?", (tablet_id,)).fetchone()
        if not r or not r["current_token"] or r["state"] not in ("sent", "filling"):
            return None
        past = (datetime.now(UTC) - timedelta(seconds=1)).isoformat(timespec="seconds")
        conn.execute("UPDATE kiosk_sessions SET expires_at=? WHERE token=? AND used_at IS NULL",
                     (past, r["current_token"]))
        conn.execute("UPDATE kiosk_tablets SET pending_token=NULL, pending_at=NULL, state='cancelled', state_at=?"
                     " WHERE id=?", (_now(), tablet_id))
        return r["current_token"]


def delete_tablet(tablet_id: str) -> None:
    with _lock, connect() as conn:
        conn.execute("DELETE FROM kiosk_tablets WHERE id=?", (tablet_id,))


# --- žádosti pacientů o pomůcky a komponenty (mobilní aplikace → sestra)

def add_component_request(patient_id: str, components: list[str], note: str | None,
                          details: dict | None = None) -> int:
    with _lock, connect() as conn:
        cur = conn.execute("INSERT INTO component_requests(patient_id,created_at,updated_at,components,note,details) "
                           "VALUES(?,?,?,?,?,?)", (patient_id, _now(), _now(), json.dumps(components), note,
                                                   json.dumps(details or {}, ensure_ascii=False)))
        return int(cur.lastrowid or 0)


def list_component_requests(patient_id: str | None = None, status: str | None = None, limit: int = 100) -> list[dict]:
    q, args = "SELECT * FROM component_requests WHERE 1=1", []
    if patient_id:
        q += " AND patient_id=?"
        args.append(patient_id)
    if status:
        q += " AND status=?"
        args.append(status)
    with _lock, connect() as conn:
        rows = conn.execute(q + " ORDER BY id DESC LIMIT ?", (*args, limit)).fetchall()
    return [_req_row(r) for r in rows]


def _req_row(r) -> dict:
    d = dict(r)
    return {**d, "components": json.loads(d["components"]), "details": json.loads(d.get("details") or "{}")}


def set_component_request_status(req_id: int, status: str, reason: str | None = None) -> bool:
    with _lock, connect() as conn:
        cur = conn.execute("UPDATE component_requests SET status=?, updated_at=?, status_reason=? WHERE id=?",
                           (status, _now(), reason, req_id))
        return cur.rowcount == 1


def get_component_request(req_id: int) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM component_requests WHERE id=?", (req_id,)).fetchone()
    return _req_row(r) if r else None


# --- deník pacienta (mobilní aplikace): nemoc, špatný spánek, potíže s maskou…

def add_diary(patient_id: str, kind: str, date_from: str, date_to: str | None, note: str | None) -> int:
    with _lock, connect() as conn:
        cur = conn.execute("INSERT INTO patient_diary(patient_id,created_at,kind,date_from,date_to,note) "
                           "VALUES(?,?,?,?,?,?)", (patient_id, _now(), kind, date_from, date_to, note))
        return int(cur.lastrowid or 0)


def list_diary(patient_id: str, limit: int = 50) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT * FROM patient_diary WHERE patient_id=? ORDER BY date_from DESC, id DESC LIMIT ?",
                            (patient_id, limit)).fetchall()
    return [dict(r) for r in rows]


def delete_diary(patient_id: str, entry_id: int) -> bool:
    with _lock, connect() as conn:
        cur = conn.execute("DELETE FROM patient_diary WHERE id=? AND patient_id=?", (entry_id, patient_id))
        return cur.rowcount == 1


# --- katalog pomůcek a předpisy (sestra předepisuje pomůcky, obrázky nahrává personál)

def _product(r) -> dict:
    return {**dict(r), "sizes": json.loads(r["sizes"]), "active": bool(r["active"])}


def list_products(include_inactive: bool = False) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT * FROM products" + ("" if include_inactive else " WHERE active=1")
                            + " ORDER BY category, name COLLATE NOCASE").fetchall()
    return [_product(r) for r in rows]


def get_product(product_id: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM products WHERE id=?", (product_id,)).fetchone()
    return _product(r) if r else None


def upsert_product(p: dict) -> dict:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO products(id,category,name,manufacturer,sizes,note,image,active,created_at,"
                     "updated_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET "
                     "category=excluded.category, name=excluded.name, manufacturer=excluded.manufacturer, "
                     "sizes=excluded.sizes, note=excluded.note, active=excluded.active, updated_at=excluded.updated_at",
                     (p["id"], p["category"], p["name"], p.get("manufacturer"), json.dumps(p.get("sizes") or []),
                      p.get("note"), p.get("image"), int(p.get("active", True)), _now(), _now()))
    return get_product(p["id"])  # type: ignore[return-value]


def set_product_image(product_id: str, image: str | None) -> None:
    with _lock, connect() as conn:
        conn.execute("UPDATE products SET image=?, updated_at=? WHERE id=?", (image, _now(), product_id))


def add_prescription(patient_id: str, items: list[dict], note: str | None, request_id: int | None) -> int:
    with _lock, connect() as conn:
        cur = conn.execute("INSERT INTO prescriptions(patient_id,created_at,items,note,request_id) VALUES(?,?,?,?,?)",
                           (patient_id, _now(), json.dumps(items, ensure_ascii=False), note, request_id))
        return int(cur.lastrowid or 0)


def list_prescriptions(patient_id: str, limit: int = 20) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT * FROM prescriptions WHERE patient_id=? ORDER BY id DESC LIMIT ?",
                            (patient_id, limit)).fetchall()
    return [{**dict(r), "items": json.loads(r["items"])} for r in rows]
# --- objednávky pomůcek (ePoukaz, docs/25)

def add_order(order: dict) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO orders(id,patient_id,created_at,created_by,payload) VALUES(?,?,?,?,?)",
                     (order["id"], order["patient_id"], order["created_at"], order.get("created_by"),
                      json.dumps(order, ensure_ascii=False)))


def list_orders(patient_id: str | None = None, limit: int = 50) -> list[dict]:
    q, args = "SELECT payload FROM orders", []
    if patient_id:
        q += " WHERE patient_id=?"
        args.append(patient_id)
    with _lock, connect() as conn:
        rows = conn.execute(q + " ORDER BY created_at DESC LIMIT ?", (*args, limit)).fetchall()
    return [json.loads(r["payload"]) for r in rows]


def count_orders(prefix: str) -> int:
    with _lock, connect() as conn:
        return int(conn.execute("SELECT COUNT(*) FROM orders WHERE id LIKE ?", (prefix + "%",)).fetchone()[0])


# --- kalendář objednávání (termíny pacientů)

def list_appointments(date_from: str | None = None, date_to: str | None = None,
                      patient_id: str | None = None) -> list[dict]:
    q, args = "SELECT * FROM appointments WHERE 1=1", []
    if date_from:
        q += " AND end >= ?"
        args.append(date_from)
    if date_to:
        q += " AND start < ?"
        args.append(date_to)
    if patient_id:
        q += " AND patient_id=?"
        args.append(patient_id)
    with _lock, connect() as conn:
        return [dict(r) for r in conn.execute(q + " ORDER BY start, id", args).fetchall()]


def delete_local_appointments() -> int:
    """Smaže všechny lokální termíny (před novým naplněním demo daty)."""
    with _lock, connect() as conn:
        return conn.execute("DELETE FROM appointments").rowcount


def get_appointment(appt_id: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM appointments WHERE id=?", (appt_id,)).fetchone()
        return dict(r) if r else None


def new_appointment_id(patient_id: str, start: str) -> str:
    base = f"{patient_id}-appt-{start[:10].replace('-', '')}"
    with _lock, connect() as conn:
        n = conn.execute("SELECT COUNT(*) AS n FROM appointments WHERE id LIKE ?", (base + "%",)).fetchone()["n"]
    return base if n == 0 else f"{base}-{n + 1:02d}"


def save_appointment(a: dict) -> None:
    now = _now()
    with _lock, connect() as conn:
        conn.execute(
            "INSERT INTO appointments(id,patient_id,start,end,minutes,kind,resource,note,status,created_by,"
            "created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET"
            " start=excluded.start, end=excluded.end,"
            " minutes=excluded.minutes, kind=excluded.kind, resource=excluded.resource, note=excluded.note,"
            " status=excluded.status, updated_at=excluded.updated_at",
            (a["id"], a["patient_id"], a["start"], a["end"], a["minutes"], a["kind"], a["resource"], a.get("note"),
             a.get("status", "booked"), a.get("created_by"), now, now))


# --- účty personálu (správce, docs/27): hesla jen jako hash (scrypt), nikdy v čitelné podobě

def list_accounts() -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT username,label,role,active,must_change,created_at,updated_at FROM staff_accounts "
                            "ORDER BY role, username").fetchall()
    return [{**dict(r), "active": bool(r["active"]), "must_change": bool(r["must_change"])} for r in rows]


def get_account(username: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM staff_accounts WHERE username=?", (username,)).fetchone()
    return {**dict(r), "active": bool(r["active"]), "must_change": bool(r["must_change"])} if r else None


def add_account(username: str, label: str, role: str, pw_hash: str, must_change: bool = True) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO staff_accounts(username,label,role,pw_hash,active,must_change,created_at,updated_at) "
                     "VALUES(?,?,?,?,1,?,?,?)", (username, label, role, pw_hash, int(must_change), _now(), _now()))


def update_account(username: str, **fields) -> bool:
    allowed = {k: v for k, v in fields.items()
               if k in ("label", "role", "pw_hash", "active", "must_change") and v is not None}
    if not allowed:
        return get_account(username) is not None
    sets = ", ".join(f"{k}=?" for k in allowed)
    with _lock, connect() as conn:
        cur = conn.execute(f"UPDATE staff_accounts SET {sets}, updated_at=? WHERE username=?",
                           (*[int(v) if k in ("active", "must_change") else v for k, v in allowed.items()], _now(),
                            username))
        return cur.rowcount == 1


def delete_account(username: str) -> bool:
    with _lock, connect() as conn:
        return conn.execute("DELETE FROM staff_accounts WHERE username=?", (username,)).rowcount == 1


# --- ePoukaz podle AMIS*HD (docs/25): jeden poukaz = jeden zdravotnický prostředek, dva stavy

def _epk(r) -> dict:
    return {**{k: r[k] for k in r.keys() if k not in ("payload", "history")}, "changed": bool(r["changed"]),
            "doc": json.loads(r["payload"]), "history": json.loads(r["history"])}


def add_epoukaz(patient_id: str, doc: dict, state: str = "rozpracovany", created_by: str | None = None,
                order_id: str | None = None, approval: str | None = None, number: str | None = None,
                issued_at: str | None = None, history: list | None = None) -> dict:
    now = _now()
    with _lock, connect() as conn:
        cur = conn.execute(
            "INSERT INTO epoukaz(patient_id,created_at,updated_at,issued_at,number,state,approval,order_id,created_by,"
            "payload,history) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (patient_id, now, now, issued_at, number, state, approval, order_id, created_by,
             json.dumps(doc, ensure_ascii=False), json.dumps(history or [], ensure_ascii=False)))
        r = conn.execute("SELECT * FROM epoukaz WHERE id=?", (cur.lastrowid,)).fetchone()
        return _epk(r)


def get_epoukaz(epk_id: int) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM epoukaz WHERE id=?", (epk_id,)).fetchone()
        return _epk(r) if r else None


def list_epoukaz(patient_id: str | None = None, date_from: str | None = None, date_to: str | None = None,
                 only_changes: bool = False) -> list[dict]:
    q, args = "SELECT * FROM epoukaz WHERE 1=1", []
    if patient_id:
        q += " AND patient_id=?"
        args.append(patient_id)
    if date_from:
        q += " AND substr(created_at,1,10) >= ?"
        args.append(date_from)
    if date_to:
        q += " AND substr(created_at,1,10) <= ?"
        args.append(date_to)
    if only_changes:
        q += " AND changed=1"
    with _lock, connect() as conn:
        return [_epk(r) for r in conn.execute(q + " ORDER BY created_at DESC, id DESC", args).fetchall()]


def save_epoukaz(epk_id: int, **fields) -> dict:
    """Změna sloupců (state, approval, number, issued_at, changed, doc, history, order_id)."""
    cols = {"doc": "payload", "history": "history"}
    sets, args = ["updated_at=?"], [_now()]
    for k, v in fields.items():
        if k in ("doc", "history"):
            v = json.dumps(v, ensure_ascii=False)
        elif k == "changed":
            v = 1 if v else 0
        sets.append(f"{cols.get(k, k)}=?")
        args.append(v)
    with _lock, connect() as conn:
        conn.execute(f"UPDATE epoukaz SET {', '.join(sets)} WHERE id=?", (*args, epk_id))
        return _epk(conn.execute("SELECT * FROM epoukaz WHERE id=?", (epk_id,)).fetchone())


# --- dokumenty z „Tvorby dokumentu“ uložené do záznamu (FHIR DocumentReference)

def add_document(d: dict) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO patient_documents(id,patient_id,title,doc_date,text,signed_by,stored,created_at)"
                     " VALUES(?,?,?,?,?,?,?,?)", (d["id"], d["patient_id"], d["title"], d["date"], d["text"],
                                                   d.get("signed_by"), d.get("stored"), _now()))


def list_documents(patient_id: str) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT id,patient_id,title,doc_date AS date,signed_by,stored,created_at,text"
                            " FROM patient_documents WHERE patient_id=? ORDER BY created_at DESC", (patient_id,))
        return [dict(r) for r in rows.fetchall()]


def count_documents(prefix: str) -> int:
    with _lock, connect() as conn:
        q = "SELECT COUNT(*) AS n FROM patient_documents WHERE id LIKE ?"
        return conn.execute(q, (prefix + "%",)).fetchone()["n"]


# --- nemoc (docs/28 §F4): epizody jsou zápisy deníku druhu „nemoc“, lékař může omluvu prodloužit

def sick_episodes(patient_id: str) -> list[dict]:
    with _lock, connect() as conn:
        rows = conn.execute("SELECT d.*, e.until AS extended_until, e.note AS extension_note FROM patient_diary d "
                            "LEFT JOIN sick_extensions e ON e.diary_id = d.id "
                            "WHERE d.patient_id=? AND d.kind='nemoc' ORDER BY d.date_from", (patient_id,)).fetchall()
    return [dict(r) for r in rows]


def close_diary(patient_id: str, entry_id: int, date_to: str) -> bool:
    with _lock, connect() as conn:
        cur = conn.execute("UPDATE patient_diary SET date_to=? WHERE id=? AND patient_id=? AND date_to IS NULL",
                           (date_to, entry_id, patient_id))
        return cur.rowcount == 1


def extend_sick(entry_id: int, until: str, by_role: str | None, note: str | None) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO sick_extensions(diary_id,until,by_role,note,created_at) VALUES(?,?,?,?,?) "
                     "ON CONFLICT(diary_id) DO UPDATE SET until=excluded.until, by_role=excluded.by_role, "
                     "note=excluded.note, created_at=excluded.created_at", (entry_id, until, by_role, note, _now()))


# --- poznámky pacienta (docs/28 §F1): soukromé, nebo sdílené s lékařem; mazání jen měkké

def _note(r) -> dict:
    return {**dict(r), "shared": bool(r["shared"]), "for_visit": bool(r["for_visit"])}


def list_notes(patient_id: str, shared_only: bool = False) -> list[dict]:
    q = "SELECT * FROM patient_notes WHERE patient_id=? AND deleted_at IS NULL"
    q += " AND shared=1" if shared_only else ""
    with _lock, connect() as conn:
        return [_note(r) for r in conn.execute(q + " ORDER BY note_date DESC, id DESC", (patient_id,)).fetchall()]


def save_note(patient_id: str, note_id: int | None, note_date: str, text: str, shared: bool,
              for_visit: bool) -> int | None:
    with _lock, connect() as conn:
        if note_id is None:
            cur = conn.execute("INSERT INTO patient_notes(patient_id,created_at,updated_at,note_date,text,shared,"
                               "for_visit) VALUES(?,?,?,?,?,?,?)",
                               (patient_id, _now(), _now(), note_date, text, int(shared), int(for_visit)))
            return int(cur.lastrowid or 0)
        cur = conn.execute("UPDATE patient_notes SET note_date=?, text=?, shared=?, for_visit=?, updated_at=? "
                           "WHERE id=? AND patient_id=? AND deleted_at IS NULL",
                           (note_date, text, int(shared), int(for_visit), _now(), note_id, patient_id))
        return note_id if cur.rowcount == 1 else None


def delete_note(patient_id: str, note_id: int) -> bool:
    with _lock, connect() as conn:
        cur = conn.execute("UPDATE patient_notes SET deleted_at=? WHERE id=? AND patient_id=? AND deleted_at IS NULL",
                           (_now(), note_id, patient_id))
        return cur.rowcount == 1


# --- zprávy pacient ↔ personál (docs/28 §F2)

def create_thread(patient_id: str, topic: str) -> int:
    with _lock, connect() as conn:
        cur = conn.execute("INSERT INTO message_threads(patient_id,topic,status,created_at,updated_at) "
                           "VALUES(?,?,?,?,?)",
                           (patient_id, topic, "open", _now(), _now()))
        return int(cur.lastrowid or 0)


def add_message(thread_id: int, author: str, author_label: str | None, text: str, image: str | None = None,
                ai_suggested: bool = False) -> int:
    status = "open" if author == "patient" else "answered"
    with _lock, connect() as conn:
        cur = conn.execute("INSERT INTO messages(thread_id,author,author_label,text,image,created_at,ai_suggested) "
                           "VALUES(?,?,?,?,?,?,?)",
                           (thread_id, author, author_label, text, image, _now(), int(ai_suggested)))
        conn.execute("UPDATE message_threads SET status=?, updated_at=? WHERE id=?", (status, _now(), thread_id))
        return int(cur.lastrowid or 0)


def get_thread(thread_id: int) -> dict | None:
    with _lock, connect() as conn:
        t = conn.execute("SELECT * FROM message_threads WHERE id=?", (thread_id,)).fetchone()
        if not t:
            return None
        msgs = conn.execute("SELECT * FROM messages WHERE thread_id=? ORDER BY id", (thread_id,)).fetchall()
    return {**dict(t), "messages": [dict(m) for m in msgs]}


def list_threads(patient_id: str | None = None, statuses: tuple[str, ...] | None = None) -> list[dict]:
    q, args = "SELECT * FROM message_threads WHERE 1=1", []
    if patient_id:
        q += " AND patient_id=?"
        args.append(patient_id)
    if statuses:
        q += f" AND status IN ({','.join('?' * len(statuses))})"
        args += list(statuses)
    with _lock, connect() as conn:
        rows = [dict(r) for r in conn.execute(q + " ORDER BY updated_at DESC", args).fetchall()]
        for r in rows:
            last = conn.execute("SELECT author, text, created_at FROM messages WHERE thread_id=? "
                                "ORDER BY id DESC LIMIT 1",
                                (r["id"],)).fetchone()
            r["last"] = dict(last) if last else None
            r["unread_staff"] = conn.execute("SELECT COUNT(*) FROM messages WHERE thread_id=? AND author='patient' "
                                             "AND read_at IS NULL", (r["id"],)).fetchone()[0]
            r["unread_patient"] = conn.execute("SELECT COUNT(*) FROM messages WHERE thread_id=? AND author='staff' "
                                               "AND read_at IS NULL", (r["id"],)).fetchone()[0]
    return rows


def mark_read(thread_id: int, author: str) -> None:
    """Označí jako přečtené zprávy druhé strany (`author` = čí zprávy se čtou)."""
    with _lock, connect() as conn:
        conn.execute("UPDATE messages SET read_at=? WHERE thread_id=? AND author=? AND read_at IS NULL",
                     (_now(), thread_id, author))


def set_thread(thread_id: int, status: str | None = None, assigned_to: str | None = None) -> bool:
    with _lock, connect() as conn:
        sets, args = ["updated_at=?"], [_now()]
        if status:
            sets.append("status=?")
            args.append(status)
        if assigned_to is not None:
            sets.append("assigned_to=?")
            args.append(assigned_to)
        cur = conn.execute(f"UPDATE message_threads SET {', '.join(sets)} WHERE id=?", (*args, thread_id))
        return cur.rowcount == 1


def threads_created_since(patient_id: str, since_iso: str) -> int:
    with _lock, connect() as conn:
        return conn.execute("SELECT COUNT(*) FROM message_threads WHERE patient_id=? AND created_at>=?",
                            (patient_id, since_iso)).fetchone()[0]


# --- potvrzení účasti SMS (odpověď „OK“), docs/26 §7

def add_confirmation(appt_id: str, patient_id: str, start: str) -> None:
    with _lock, connect() as conn:
        conn.execute("INSERT INTO visit_confirmations(appt_id,patient_id,start,sent_at) VALUES(?,?,?,?)"
                     " ON CONFLICT(appt_id) DO UPDATE SET start=excluded.start, sent_at=excluded.sent_at,"
                     " status='pending', reply_text=NULL, replied_at=NULL", (appt_id, patient_id, start, _now()))


def get_confirmation(appt_id: str) -> dict | None:
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM visit_confirmations WHERE appt_id=?", (appt_id,)).fetchone()
        return dict(r) if r else None


def open_confirmation(patient_id: str, now_iso: str) -> dict | None:
    """Nejbližší budoucí termín pacienta, který čeká na potvrzení (nebo má nejasnou odpověď)."""
    with _lock, connect() as conn:
        r = conn.execute("SELECT * FROM visit_confirmations WHERE patient_id=? AND status IN ('pending','unclear')"
                         " AND start >= ? ORDER BY start LIMIT 1", (patient_id, now_iso[:16])).fetchone()
        return dict(r) if r else None


def set_confirmation(appt_id: str, status: str, reply: str) -> None:
    with _lock, connect() as conn:
        conn.execute("UPDATE visit_confirmations SET status=?, reply_text=?, replied_at=? WHERE appt_id=?",
                     (status, reply[:300], _now(), appt_id))


def patient_by_phone(phone: str) -> str | None:
    digits = "".join(ch for ch in phone if ch.isdigit())[-9:]
    if len(digits) < 9:
        return None
    with _lock, connect() as conn:
        for r in conn.execute("SELECT patient_id, phone FROM patient_contacts").fetchall():
            if "".join(ch for ch in r["phone"] if ch.isdigit())[-9:] == digits:
                return r["patient_id"]
    return None
