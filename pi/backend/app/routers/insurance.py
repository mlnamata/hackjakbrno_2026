"""Export pro pojišťovnu při žádosti o PAP přístroj (docs/25 §5).

Jedno PDF s dokumenty, které pojišťovna / revizní lékař chce: zpráva z polygrafie, zpráva z titrace PSG, kontrola PAP,
příloha k žádosti o CPAP/BiPAP a noční protokol PSG. U každé zprávy se použije poslední podepsaná (finální); když
žádná není, vygeneruje se z dat jako KONCEPT (výrazně označený, nepodepsaný). Chybějící podklad = strana
„údaj chybí“ s důvodem, nic se nedomýšlí. Pacient je jen pseudonym, identifikaci doplní NIS při odeslání.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from app import store
from app.domain.psg_protocol import summarize
from app.reports import render
from app.reports.pdf import render_bundle
from app.services import datastore
from app.services.patient_view import PatientView

router = APIRouter(tags=["insurance"])
DOCS = [("pg", "Zpráva z polygrafie"), ("psg-titrace", "Zpráva z titrace PSG"),
        ("ambulantni-kontrola-pap", "Kontrola PAP"), ("zadost-pap", "Příloha k žádosti o PAP")]
STATUS_CS = {"final": "podepsaná", "draft": "KONCEPT, nepodepsáno", "missing": "údaj chybí"}


def _documents(v: PatientView) -> list[dict]:
    stored = store.list_reports(v.id)
    out = []
    for tpl, label in DOCS:
        final = next((r for r in stored if r.get("template") == tpl and r.get("status") == "final"), None)
        if final:
            out.append({"key": tpl, "label": label, "status": "final", "source": final["id"], "title": final["title"],
                        "text": final["text_mono"], "warnings": []})
            continue
        try:
            rep = render.build(v, tpl)
        except ValueError as e:
            out.append({"key": tpl, "label": label, "status": "missing", "source": None, "title": label,
                        "text": f"{label}\n{v.display}\n\nÚdaj chybí: {e}", "warnings": []})
            continue
        text = render.rebuild_text(rep, rep["display"])
        out.append({"key": tpl, "label": label, "status": "draft", "source": None, "title": rep["title"],
                    "text": "KONCEPT – NEPODEPSÁNO, před odesláním zprávu finalizujte\n\n" + text,
                    "warnings": [w["text"] for w in rep.get("warnings", [])]})
    prots = store.list_psg_protocols(v.id)
    if prots:
        p = prots[0]
        sm = summarize(p["payload"])
        body = f"Noční protokol (PSG)\n{v.display}\n\n{sm['text']}\n"
        if sm["table"]:
            body += "\n" + render.mono_table(sm["table"]) + "\n"
        out.append({"key": "psg-protokol", "label": "Noční protokol (PSG)", "status": "final", "source": p["id"],
                    "title": "Noční protokol (PSG)", "text": body, "warnings": []})
    else:
        out.append({"key": "psg-protokol", "label": "Noční protokol (PSG)", "status": "missing", "source": None,
                    "title": "Noční protokol (PSG)",
                    "text": f"Noční protokol (PSG)\n{v.display}\n\nÚdaj chybí: protokol spánkového technika "
                            "není v záznamu (Detail pacienta → Noční protokol).", "warnings": []})
    return out


def _cover(v: PatientView, docs: list[dict]) -> str:
    now = datetime.now(UTC)
    lines = ["PODKLADY K ŽÁDOSTI O PAP PŘÍSTROJ PRO ZDRAVOTNÍ POJIŠŤOVNU", "",
             f"Pacient: {v.display} (identifikaci doplní nemocniční systém při odeslání)",
             f"Vytvořeno: {now.day}. {now.month}. {now.year}, Spánkové centrum FN Brno (ClinicFlow)", "",
             "Obsah:"]
    for i, d in enumerate(docs, 1):
        lines.append(f"  {i}. {d['label']:<28} {STATUS_CS[d['status']]}")
    warn = [f"  - {d['label']}: {w}" for d in docs for w in d["warnings"]]
    if warn:
        lines += ["", "Upozornění ke kontrole úplnosti:", *warn]
    if any(d["status"] != "final" for d in docs):
        lines += ["", "Pozor: některé dokumenty nejsou podepsané nebo chybí. Pojišťovna obvykle vyžaduje",
                  "podepsané zprávy; koncepty před odesláním finalizujte v editoru zpráv."]
    return "\n".join(lines) + "\n"


@router.get("/patients/{pid}/insurance-export", response_model=None)
def insurance_export(pid: str, format: Literal["pdf", "json"] = "pdf") -> Response | dict:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    v = PatientView(data[pid], datastore.demo_today(data))
    docs = _documents(v)
    if format == "json":  # přehled pro tlačítko v UI (co bude v balíku a v jakém stavu)
        return {"patient_id": v.id, "patient_display": v.display,
                "documents": [{k: d[k] for k in ("key", "label", "status", "source", "warnings")} for d in docs]}
    try:
        body = render_bundle(f"Podklady pro pojišťovnu {v.id}",
                             [("Obsah", _cover(v, docs))] + [(d["label"], d["text"]) for d in docs])
    except RuntimeError as e:
        raise HTTPException(503, "pdf_font_missing") from e
    name = f"{v.id}-podklady-pojistovna-{datetime.now(UTC).strftime('%Y%m%d')}.pdf"
    return Response(body, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
