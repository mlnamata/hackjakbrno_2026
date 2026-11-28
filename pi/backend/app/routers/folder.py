"""Složka pacienta (#92): vše o pacientovi na jednom místě a nahrávání souborů do FHIR.

`GET /patients/{pid}/folder` skládá položky ze všech zdrojů (soubory, dokumenty z Tvorby dokumentu, lékařské
zprávy, vyšetření, dotazníky, protokoly PSG, předkontrolní dotazníky, objednávky, ePoukazy, vlákna zpráv).
Každá položka nese odkaz na FHIR resource, kam se dá v UI přejít, a případně stažení originálu.
Výpadek jednoho zdroje složku nezablokuje: položka `partial` řekne, co chybí.
`POST /patients/{pid}/files` uloží libovolný povolený soubor (PDF, foto, sken, DOCX, TXT, CSV, HL7…) do FHIR
a vytáhne z něj text (app/services/patient_files.py); rozpoznaný export přístroje jde jedním klikem do importu.
"""

from __future__ import annotations

import logging
from urllib.parse import quote

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse, PlainTextResponse, Response

from app import store
from app.routers.messages import TOPICS
from app.services import datastore, imports, patient_files
from app.services.patient_view import PatientView, code_of, is_ess_response

log = logging.getLogger(__name__)
router = APIRouter(tags=["folder"])

CATEGORIES = {
    "file": "Nahrané soubory a přílohy",
    "document": "Dokumenty z Tvorby dokumentu",
    "report": "Lékařské zprávy",
    "diagnostics": "Vyšetření (PG, PSG, titrace)",
    "questionnaire": "Dotazníky",
    "protocol": "Noční protokoly PSG",
    "order": "Objednávky a ePoukazy",
    "thread": "Zprávy s pacientem",
}


def _view(pid: str) -> PatientView:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    return PatientView(data[pid], datastore.demo_today(data))


def _item(
    cat: str,
    id_: str,
    title: str,
    date: str | None,
    detail: str | None = None,
    fhir: str | None = None,
    href: str | None = None,
    download: str | None = None,
    **extra,
) -> dict:
    return {
        "id": id_,
        "category": cat,
        "category_label": CATEGORIES[cat],
        "title": title,
        "date": date or "",
        "detail": detail,
        "fhir": fhir,
        "href": href,
        "download": download,
        **extra,
    }


def _files(pid: str) -> list[dict]:
    out = []
    for f in patient_files.list_files(pid):
        size = f"{f['size'] / 1024:.0f} kB" if f["size"] < 1024 * 1024 else f"{f['size'] / 1048576:.1f} MB"
        out.append(
            _item(
                "file",
                f["id"],
                f["title"],
                f["created_at"],
                f"{f['kind_label']} · {size} · {f['source_label']}",
                f"DocumentReference/{f['id']}",
                download=f"/api/v1/patients/{pid}/files/{f['id']}",
                file=f,
            )
        )
    return out


def _documents(pid: str) -> list[dict]:
    return [
        _item(
            "document",
            d["id"],
            d.get("title") or "Dokument",
            d.get("created_at") or d.get("date"),
            f"podepsal {d.get('signed_by') or 'lékař'}",
            f"DocumentReference/{d['id']}",
            href=f"/pacienti/{pid}/dokument",
        )
        for d in store.list_documents(pid)
    ]


def _reports(pid: str) -> list[dict]:
    out = []
    for r in store.list_reports(pid):
        final = r.get("status") == "final"
        out.append(
            _item(
                "report",
                r["id"],
                r.get("title") or "Zpráva",
                r.get("created_at") or r.get("finalized_at"),
                "finalizovaná, podepsaná" if final else "koncept",
                f"Composition/{r['id']}" if final else None,
                href=f"/zpravy/{r['id']}",
                status=r.get("status"),
            )
        )
    return out


def _clinical(pid: str) -> list[dict]:
    v = _view(pid)
    out = []
    for rep in v.reports:
        kind = code_of(rep)
        out.append(
            _item(
                "diagnostics",
                rep["id"],
                rep["code"].get("text") or kind.upper(),
                rep.get("effectiveDateTime"),
                rep.get("conclusion"),
                f"DiagnosticReport/{rep['id']}",
                href=f"/pacienti/{pid}/vysetreni/{rep['id']}",  # výsledkový list ve formě FN Brno (#93)
            )
        )
    for qr in v.r.get("QuestionnaireResponse", []):
        if is_ess_response(qr):
            total = next(
                (
                    i["answer"][0].get("valueInteger")
                    for i in qr.get("item", [])
                    if i.get("linkId") == "ess-total" and i.get("answer")
                ),
                None,
            )
            out.append(
                _item(
                    "questionnaire",
                    qr["id"],
                    "Epworthská škála spavosti (ESS)",
                    qr.get("authored"),
                    f"skóre {total} z 24" if total is not None else "neúplný dotazník",
                    f"QuestionnaireResponse/{qr['id']}",
                    href=f"/pacienti/{pid}",
                )
            )
    return out


def _prechecks(pid: str) -> list[dict]:
    return [
        _item(
            "questionnaire",
            f"precheck-{p['id']}",
            "Dotazník před kontrolou",
            p.get("submitted_at"),
            f"ESS {p['payload'].get('ess_total')}" if p.get("payload", {}).get("ess_total") is not None else None,
            href=f"/pacienti/{pid}",
        )
        for p in store.list_prechecks(pid)
    ]


def _protocols(pid: str) -> list[dict]:
    return [
        _item(
            "protocol",
            p["id"],
            "Noční protokol PSG",
            p.get("measured_on") or p.get("created_at"),
            p.get("status"),
            f"QuestionnaireResponse/{p['id']}",
            href=f"/pacienti/{pid}/protokol",
        )
        for p in store.list_psg_protocols(pid)
    ]


def _orders(pid: str) -> list[dict]:
    out = [
        _item(
            "order",
            str(o["id"]),
            "Objednávka pomůcek",
            o.get("created_at"),
            o.get("status_label") or o.get("status"),
            href=f"/pacienti/{pid}/objednavka",
        )
        for o in store.list_orders(pid)
    ]
    out += [
        _item(
            "order",
            f"epk-{e['id']}",
            f"ePoukaz {e.get('number') or '(koncept)'}",
            e.get("created_at"),
            e.get("state_label") or e.get("state"),
            href=f"/pacienti/{pid}/epoukaz",
        )
        for e in store.list_epoukaz(pid)
    ]
    return out


def _threads(pid: str) -> list[dict]:
    return [
        _item(
            "thread",
            f"thread-{t['id']}",
            f"Zprávy: {TOPICS.get(t.get('topic'), t.get('topic'))}",
            t.get("updated_at"),
            (t.get("last") or {}).get("text"),
            f"Task/thread-{t['id']}",
            href=f"/zpravy-pacientu?thread={t['id']}",
        )
        for t in store.list_threads(pid)
    ]


SOURCES = [
    ("file", _files),
    ("document", _documents),
    ("report", _reports),
    ("diagnostics", _clinical),
    ("questionnaire", _prechecks),
    ("protocol", _protocols),
    ("order", _orders),
    ("thread", _threads),
]


@router.get("/patients/{pid}/folder")
def folder(pid: str) -> dict:
    _view(pid)
    items, partial = [], []
    for cat, fn in SOURCES:
        try:
            items += fn(pid)
        except HTTPException as e:
            if e.status_code == 404:
                raise
            partial.append(CATEGORIES[cat])
        except Exception:  # noqa: BLE001 - jeden zdroj nesmí shodit celou složku
            log.exception("složka %s: zdroj %s selhal", pid, cat)
            partial.append(CATEGORIES[cat])
    items.sort(key=lambda i: i["date"] or "", reverse=True)
    counts = {k: sum(1 for i in items if i["category"] == k) for k in CATEGORIES}
    return {
        "patient_id": pid,
        "categories": CATEGORIES,
        "counts": counts,
        "items": items,
        "partial": sorted(set(partial)),
    }


@router.post("/patients/{pid}/files")
async def upload(
    pid: str, file: UploadFile = File(...), title: str | None = Form(None), author: str = Form("personál ambulance")
) -> dict:
    _view(pid)
    data = await file.read(patient_files.MAX_BYTES + 1)
    try:
        return patient_files.store_file(pid, file.filename or "soubor", data, "upload", author, title=title)
    except patient_files.FileRejected as e:
        raise HTTPException(e.status, e.code) from e


@router.get("/patients/{pid}/files")
def list_files(pid: str) -> list[dict]:
    _view(pid)
    return patient_files.list_files(pid)


@router.get("/patients/{pid}/files/{file_id}")
def download(pid: str, file_id: str, inline: bool = True) -> Response:
    got = patient_files.get_bytes(pid, file_id)
    if not got:
        raise HTTPException(404, "file_not_found")
    row, data = got
    disp = "inline" if inline else "attachment"
    return Response(
        data,
        media_type=row["content_type"],
        headers={
            "content-disposition": f"{disp}; filename*=UTF-8''{quote(row['name'])}",
            "cache-control": "private, max-age=3600",
            "x-content-type-options": "nosniff",
        },
    )


@router.get("/patients/{pid}/files/{file_id}/text")
def file_text(pid: str, file_id: str) -> PlainTextResponse:
    text = patient_files.get_text(pid, file_id)
    if text is None:
        raise HTTPException(404, "file_not_found")
    return PlainTextResponse(text)


@router.post("/patients/{pid}/files/{file_id}/ocr")
def file_ocr(pid: str, file_id: str) -> dict:
    """Text přílohy pro kontrolu personálem (fotka nebo sken od pacienta). Text vytažený při nahrání se vrátí hned;
    když chybí (OCR tehdy nebylo k dispozici), přečte se teď. Do záznamu jde až po potvrzení (POST /documents)."""
    got = patient_files.get_bytes(pid, file_id)
    if not got:
        raise HTTPException(404, "file_not_found")
    row, data = got
    text, method = patient_files.get_text(pid, file_id) or "", row.get("text_method") or "none"
    if not text.strip():
        text, method = patient_files.extract_text(row["kind"], data)
    from app.importers import ocr

    return {"text": (text or "").strip(), "method": method, "ocr_available": ocr.available(),
            "import_kind": row.get("import_kind") or patient_files.import_kind(row["kind"], row["name"], text or "")}


@router.get("/patients/{pid}/files/{file_id}/fhir")
def file_fhir(pid: str, file_id: str) -> JSONResponse:
    doc = patient_files.fhir_view(pid, file_id)
    if doc is None:
        raise HTTPException(404, "file_not_found")
    return JSONResponse(doc, media_type="application/fhir+json")


@router.post("/patients/{pid}/files/{file_id}/import")
def to_import(pid: str, file_id: str, kind: str | None = None) -> dict:
    """Soubor ze složky do strukturovaného importu (náhled → potvrzení lékařem v /import)."""
    got = patient_files.get_bytes(pid, file_id)
    if not got:
        raise HTTPException(404, "file_not_found")
    row, data = got
    k = kind or row.get("import_kind")
    if not k:
        raise HTTPException(422, "not_importable")
    try:
        return imports.create_preview(k, row["name"], data, pid)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
