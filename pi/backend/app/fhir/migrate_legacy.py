"""Jednorázová migrace pacientských záznamů ze starých tabulek SQLite do FHIR (IRIS), #82.

Staré řádky zůstávají v SQLite jako záloha. Migrace je idempotentní (PUT) a po každé tabulce si v nastavení
`legacy_migrated:<tabulka>` zapamatuje, že proběhla. Při výpadku IRIS vyhodí 503 a zkusí se znovu při dalším startu.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Iterable
from datetime import UTC, datetime

from app import store
from app.fhir import epoukaz as epoukaz_fhir
from app.fhir import orders as orders_fhir
from app.fhir import records
from app.fhir.psg_protocol import build_response

BATCH = 50


def _diary_rows(conn) -> Iterable[dict]:
    ext = {r["diary_id"]: {"until": r["until"], "by_role": r["by_role"], "note": r["note"],
                           "created_at": r["created_at"]} for r in conn.execute("SELECT * FROM sick_extensions")}
    for r in conn.execute("SELECT * FROM patient_diary"):
        d = dict(r)
        if d["id"] in ext:
            d["sick_extension"] = ext[d["id"]]
        yield d


def _report_resources(conn) -> Iterable[dict]:
    for r in conn.execute("SELECT payload, created_at FROM reports"):
        yield store._report_resource(json.loads(r["payload"]), r["created_at"])


def _thread_rows(conn) -> Iterable[dict]:
    for t in conn.execute("SELECT * FROM message_threads"):
        d = dict(t)
        last = conn.execute("SELECT author, text, created_at FROM messages WHERE thread_id=? ORDER BY id DESC LIMIT 1",
                            (d["id"],)).fetchone()
        unread = {a: conn.execute("SELECT COUNT(*) FROM messages WHERE thread_id=? AND author=? AND read_at IS NULL",
                                  (d["id"], a)).fetchone()[0] for a in ("patient", "staff")}
        yield {**d, "last": dict(last) if last else None, "unread_staff": unread["patient"],
               "unread_patient": unread["staff"]}


def _message_rows(conn) -> Iterable[dict]:
    pids = {r["id"]: r["patient_id"] for r in conn.execute("SELECT id, patient_id FROM message_threads")}
    for m in conn.execute("SELECT * FROM messages"):
        if m["thread_id"] in pids:
            yield {**dict(m), "patient_id": pids[m["thread_id"]]}


def _document_resource(row: dict) -> dict:
    from datetime import date

    from app.routers.documents import DocumentIn, resource  # pozdní import: router importuje store
    body = DocumentIn(title=row["title"], date=date.fromisoformat(row["date"]), text=row["text"],
                      signed_by=row["signed_by"] or "lékař")
    return records.tag(resource(row["id"], row["patient_id"], body, row["created_at"]), "document", row)


def _intake_resource(row: dict) -> list[dict]:
    """Patient už je ve FHIR: jen se označí hashem RČ. Čeká-li ještě v outboxu, přeskočí se (nic se nepřepisuje)."""
    patient = records.get("Patient", row["patient_id"])
    return [store._intake_resource(row, patient)] if patient else []


# tabulka -> (druh pro next_seq nebo None, dotaz/generátor řádků, builder resource)
def _plain(table: str) -> Callable:
    return lambda conn: (dict(r) for r in conn.execute(f"SELECT * FROM {table}"))  # noqa: S608 - pevný název


_TABLES: list[tuple[str, str | None, Callable, Callable]] = [
    ("patient_notes", "patient-note", lambda c: (store._note(r) for r in c.execute("SELECT * FROM patient_notes")),
     store._note_resource),
    ("patient_diary", "diary", _diary_rows, store._diary_resource),
    ("prescriptions", "prescription",
     lambda c: ({**dict(r), "items": json.loads(r["items"])} for r in c.execute("SELECT * FROM prescriptions")),
     store._rx_resource),
    ("component_requests", "component-request",
     lambda c: (store._req_row(r) for r in c.execute("SELECT * FROM component_requests")), store._req_resource),
    ("patient_attrs", None, _plain("patient_attrs"), store._attr_resource),
    ("patient_contacts", None, _plain("patient_contacts"), store._contact_resource),
    ("visit_confirmations", None, _plain("visit_confirmations"), store._confirmation_resource),
    ("reports", None, _report_resources, lambda res: res),
    ("patient_documents", None,
     lambda c: (dict(r) for r in c.execute("SELECT id,patient_id,title,doc_date AS date,signed_by,stored,created_at,"
                                           "text FROM patient_documents")), _document_resource),
    ("orders", None, lambda c: (json.loads(r["payload"]) for r in c.execute("SELECT payload FROM orders")),
     lambda o: [*orders_fhir.item_requests(o), orders_fhir.group(o)]),
    ("epoukaz", "epoukaz", lambda c: (store._epk(r) for r in c.execute("SELECT * FROM epoukaz")),
     epoukaz_fhir.resource),
    ("message_threads", "message-thread", _thread_rows, store._thread_resource),
    ("messages", "message", _message_rows, store._msg_resource),
    ("precheck_responses", "precheck",
     lambda c: ({**dict(r), "payload": json.loads(r["payload"])}
                for r in c.execute("SELECT * FROM precheck_responses")),
     store._precheck_basic),
    ("kiosk_submissions", "kiosk-submission", _plain("kiosk_submissions"), store._kiosk_resource),
    ("psg_protocols", None,
     lambda c: ({**dict(r), "payload": json.loads(r["payload"])} for r in c.execute("SELECT * FROM psg_protocols")),
     lambda r: build_response(r["patient_id"], r["id"], r["payload"], datetime.fromisoformat(r["created_at"])
                              .astimezone(UTC))),
    ("intake_patients", None, _plain("intake_patients"), _intake_resource),
    ("appointments", None, _plain("appointments"), store._appt_resource),
]


def migrate() -> dict[str, int]:
    """Přenese staré řádky do FHIR. Vrátí počet přenesených záznamů po tabulkách (hotové tabulky se přeskočí)."""
    done: dict[str, int] = {}
    for table, seq_kind, source, build in _TABLES:
        flag = f"legacy_migrated:{table}"
        if store.get_setting(flag) == "1":
            continue
        with store.connect() as conn:
            items = list(source(conn))
        built = [build(i) for i in items]
        resources = [r for b in built for r in (b if isinstance(b, list) else [b])]
        for i in range(0, len(resources), BATCH):
            records.save(*resources[i:i + BATCH])
        if seq_kind:
            store.next_seq(seq_kind, at_least=max((int(i["id"]) for i in items), default=0))
        store.set_setting(flag, "1")
        if table == "patient_diary":
            store.set_setting("legacy_migrated:sick_extensions", "1")
        done[table] = len(resources)
    return done
