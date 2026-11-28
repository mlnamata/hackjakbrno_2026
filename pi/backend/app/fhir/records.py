"""Pacientské záznamy aplikace ve FHIR (IRIS). Jediný zdroj pravdy, SQLite drží jen stav aplikace (D-02, #82).

Každý záznam je standardní FHIR resource (Basic, DeviceRequest, Task, DocumentReference…) s:
- `meta.tag` {app-record}|<kind>: podle něj se záznamy hledají (`_tag` IRIS podporuje),
- extension app-record = JSON řádku, jak ho vrací store.py (UI a routery se nemění).

ponytail: řádek v extension zdvojuje část polí resource. Strojově čitelné jsou pole resource (subject, status,
datum, text). Upgrade: mapovat pole oběma směry a extension zrušit.

Výpadek IRIS: `save` vyhodí HTTP 503, nic se tiše neztratí ani nezapíše jinam. `find`/`get` vrátí poslední
úspěšně načtený výsledek stejného dotazu (jen pro čtení), a když žádný není, 503.
Zápis z tabletu (pacient čeká u přístroje) smí jít do outboxu: `save(..., outbox_ok=True)`.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx
from fastapi import HTTPException

from app.fhir.client import FhirClient, FhirError

TAG_SYSTEM = "https://somnoflow.cz/fhir/CodeSystem/app-record"
EXT_URL = "https://somnoflow.cz/fhir/StructureDefinition/app-record"
# Testy sem dají falešný FHIR server (tests/fhir_fake.py). V provozu None = skutečné IRIS z FHIR_BASE_URL.
TRANSPORT: httpx.BaseTransport | None = None

_NON_BMP = re.compile("[\U00010000-\U0010FFFF]")
_BAD_ID = re.compile(r"[^A-Za-z0-9.\-]")

# ponytail: poslední úspěšná čtení pro výpadek IRIS, v paměti procesu. Klíčů je řádově pacienti × druhy
# (stovky, desítky kB). Upgrade: LRU s limitem, až pacientů budou tisíce.
_last: dict[str, Any] = {}
log = logging.getLogger("somnoflow.records")

UNAVAILABLE = "Úložiště pacientských dat (FHIR, IRIS) je nedostupné. Zkuste to prosím za chvíli."


def _client() -> FhirClient:
    return FhirClient(transport=TRANSPORT)


def bmp(text: str | None) -> str | None:
    """IRIS odmítne FHIR string se znaky mimo BMP (emoji), viz regex string v R4. Nahradí je „�“."""
    return _NON_BMP.sub("�", text) if text else text


def fid(*parts: Any) -> str:
    """FHIR id z částí: povolené jen [A-Za-z0-9-.], max 64 znaků."""
    s = _BAD_ID.sub("-", "-".join(str(p) for p in parts))
    if not s or len(s) > 64:
        raise ValueError(f"neplatné FHIR id: {s!r}")
    return s


def tag(resource: dict, kind: str, row: dict) -> dict:
    """Označí resource jako záznam aplikace a přiloží řádek. JSON jako ASCII (\\uXXXX): projde i emoji."""
    meta = resource.setdefault("meta", {})
    meta["tag"] = [t for t in meta.get("tag", []) if t.get("system") != TAG_SYSTEM]
    meta["tag"].append({"system": TAG_SYSTEM, "code": kind})
    resource["extension"] = [e for e in resource.get("extension", []) if e.get("url") != EXT_URL]
    resource["extension"].append({"url": EXT_URL, "valueString": json.dumps(row, ensure_ascii=True, default=str)})
    return resource


def row_of(resource: dict) -> dict | None:
    for e in resource.get("extension", []):
        if e.get("url") == EXT_URL:
            return json.loads(e["valueString"])
    return None


def _invalidate(resources: list[dict]) -> None:
    from app.services import datastore  # import uvnitř: datastore → fhir.client, bez cyklu

    if any(r["resourceType"] in datastore.TYPES for r in resources):
        datastore.invalidate()


def save(*resources: dict, outbox_ok: bool = False) -> str:
    """Zapíše resources jednou transakcí (PUT, idempotentní). Vrátí "fhir", nebo "outbox" při výpadku a outbox_ok."""
    items = list(resources)
    client = _client()
    try:
        client.transaction(items)
    except (FhirError, httpx.HTTPError) as e:
        if outbox_ok and not isinstance(e, FhirError):
            from app import store

            store.add_outbox("fhir-transaction", items, error=str(e)[:500])
            return "outbox"
        if isinstance(e, FhirError) and e.status < 500:
            raise HTTPException(422, f"FHIR server záznam odmítl: {str(e)[:300]}") from e
        raise HTTPException(503, UNAVAILABLE) from e
    finally:
        client.close()
    _invalidate(items)
    return "fhir"


def _stale(key: str, e: Exception) -> Any:
    """Výpadek IRIS: vrátí poslední úspěšné čtení stejného dotazu (jako snímek v datastore), jinak 503."""
    if key in _last:
        log.warning("FHIR nedostupný, vracím poslední známý výsledek %s: %s", key[:120], e)
        return _last[key]
    raise HTTPException(503, UNAVAILABLE) from e


def get(rtype: str, rid: str) -> dict | None:
    key = f"{rtype}/{rid}"
    client = _client()
    try:
        _last[key] = client.read(rtype, rid)
    except FhirError as e:
        if e.status not in (404, 410):
            return _stale(key, e)
        _last[key] = None
    except httpx.HTTPError as e:
        return _stale(key, e)
    finally:
        client.close()
    return _last[key]


def get_row(rtype: str, rid: str) -> dict | None:
    res = get(rtype, rid)
    return row_of(res) if res else None


def find(rtype: str, kind: str, patient_id: str | None = None, **params: Any) -> list[dict]:
    """Záznamy daného druhu, volitelně jednoho pacienta. Další params = standardní search parametry FHIR.

    ponytail: IRIS odmítne dotaz s > 1000 výsledky (413). Záznamy jednoho pacienta jsou daleko pod limitem.
    Dotazy přes všechny pacienty filtruj (status…). Upgrade: _lastUpdated okno nebo stránkování přes _sort.
    """
    q: dict[str, Any] = {"_tag": f"{TAG_SYSTEM}|{kind}", **params}
    if patient_id:
        q["patient"] = f"Patient/{patient_id}"  # 'patient' mají všechny použité typy (ověřeno na IRIS)
    key = rtype + json.dumps(q, sort_keys=True)
    client = _client()
    try:
        _last[key] = client.search(rtype, q)
    except (FhirError, httpx.HTTPError) as e:
        return _stale(key, e)
    finally:
        client.close()
    return _last[key]


def rows(rtype: str, kind: str, patient_id: str | None = None, **params: Any) -> list[dict]:
    return [r for r in (row_of(res) for res in find(rtype, kind, patient_id, **params)) if r is not None]


def delete(rtype: str, rid: str) -> None:
    client = _client()
    try:
        client.delete(rtype, rid)
    except FhirError as e:
        if e.status not in (404, 410):
            raise HTTPException(503, UNAVAILABLE) from e
    except httpx.HTTPError as e:
        raise HTTPException(503, UNAVAILABLE) from e
    finally:
        client.close()
    from app.services import datastore

    if rtype in datastore.TYPES:
        datastore.invalidate()
