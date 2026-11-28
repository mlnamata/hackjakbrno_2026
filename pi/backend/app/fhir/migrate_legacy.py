"""Jednorázová migrace pacientských záznamů ze starých tabulek SQLite do FHIR (IRIS), #82.

Staré řádky zůstávají v SQLite jako záloha. Migrace je idempotentní (PUT) a po každé tabulce si v nastavení
`legacy_migrated:<tabulka>` zapamatuje, že proběhla. Při výpadku IRIS vyhodí 503 a zkusí se znovu při dalším startu.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Iterable

from app import store
from app.fhir import records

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
        resources = [build(i) for i in items]
        for i in range(0, len(resources), BATCH):
            records.save(*resources[i:i + BATCH])
        if seq_kind:
            store.next_seq(seq_kind, at_least=max((int(i["id"]) for i in items), default=0))
        store.set_setting(flag, "1")
        if table == "patient_diary":
            store.set_setting("legacy_migrated:sick_extensions", "1")
        done[table] = len(resources)
    return done
