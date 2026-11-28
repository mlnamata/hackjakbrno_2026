"""Varianty dotazníku pro tablet (šablony). Lékař nebo sestra skládá dotazník z bloků a vlastních otázek.

- Blok `ess`: Epworthská škála (8 otázek, skóre počítá app/domain/ess.py). Validovaný nástroj, otázky se nemění,
  blok jde jen zapnout nebo vypnout.
- Blok `body`: výška, váha, obvody, tlak a tep (stejně jako dosud).
- Vlastní otázky: ano/ne, výběr z možností, škála 0–10, číslo, text. Odpovědi se ukládají jako FHIR
  QuestionnaireResponse s textem otázky, žádné skóre se z nich nepočítá.

Předvolby (PRESETS) jsou v kódu a nemění se, „vstupni“ je původní dotazník (ESS + výška a váha). Vlastní šablony
jsou FHIR Questionnaire v IRIS (app/fhir/records.py, tag questionnaire-template).
"""

from __future__ import annotations

import re
import secrets
from datetime import UTC, datetime
from typing import Literal
from urllib.parse import unquote

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.fhir import codes as c
from app.fhir import records

router = APIRouter(tags=["questionnaires"])

KIND = "questionnaire-template"
DEFAULT_ID = "vstupni"
Q_CANON = f"{c.BASE}/Questionnaire/tablet"
QType = Literal["yesno", "choice", "scale", "number", "text"]


def _q(link: str, text: str, qtype: str, options: list[str] | None = None, required: bool = False) -> dict:
    return {"linkId": link, "text": text, "type": qtype, "options": options or [], "required": required}


FREQ = ["nikdy", "občas", "často", "skoro každou noc"]
PRESETS: list[dict] = [
    {"id": DEFAULT_ID, "name": "Vstupní dotazník (ESS, výška, váha)",
     "description": "Původní dotazník: Epworthská škála spavosti a výška, váha, obvody, tlak.",
     "ess": True, "body": True, "questions": []},
    {"id": "kontrola-pap", "name": "Kontrola léčby PAP",
     "description": "Před kontrolou pacienta s přístrojem: používání, maska, potíže.",
     "ess": True, "body": False, "questions": [
         _q("pap-1", "Používáte přístroj každou noc?", "yesno", required=True),
         _q("pap-2", "Kolik hodin za noc přístroj přibližně používáte?", "number"),
         _q("pap-3", "Uniká vám vzduch kolem masky?", "choice", FREQ),
         _q("pap-4", "Máte ráno sucho v ústech nebo v nose?", "yesno"),
         _q("pap-5", "Máte od masky otlaky nebo podrážděnou kůži?", "yesno"),
         _q("pap-6", "Jak se cítíte přes den ve srovnání s dobou před léčbou?", "choice",
            ["lépe", "stejně", "hůře"]),
         _q("pap-7", "Chcete lékaři něco sdělit?", "text"),
     ]},
    {"id": "uvodni-anamneza", "name": "Úvodní anamnéza spánku",
     "description": "První návštěva: ESS, tělesné míry a otázky na chrápání a spánek.",
     "ess": True, "body": True, "questions": [
         _q("an-1", "Chrápete?", "choice", FREQ),
         _q("an-2", "Všiml si někdo, že ve spánku přestáváte dýchat?", "yesno"),
         _q("an-3", "Probouzíte se ráno s bolestí hlavy?", "choice", FREQ),
         _q("an-4", "Kolikrát za noc obvykle vstáváte na toaletu?", "number"),
         _q("an-5", "Jak dlouho vám obvykle trvá usnout (v minutách)?", "number"),
         _q("an-6", "Užíváte léky na spaní?", "yesno"),
         _q("an-7", "Jak hodnotíte kvalitu svého spánku? (0 = velmi špatná, 10 = výborná)", "scale"),
     ]},
    {"id": "jen-ess", "name": "Jen Epworthská škála (ESS)",
     "description": "Rychlé zopakování skóre spavosti bez dalších údajů.",
     "ess": True, "body": False, "questions": []},
]
PRESET_IDS = {p["id"] for p in PRESETS}


class QuestionIn(BaseModel):
    linkId: str | None = Field(default=None, pattern=r"^[a-z0-9-]{1,40}$")
    text: str = Field(min_length=1, max_length=300)
    type: QType
    options: list[str] = Field(default_factory=list, max_length=10)
    required: bool = False


class TemplateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=300)
    ess: bool = True
    body: bool = False
    questions: list[QuestionIn] = Field(default_factory=list, max_length=30)


def _clean(body: TemplateIn) -> dict:
    """Zkontroluje šablonu a doplní chybějící linkId (q1, q2, …). Výběr musí mít 2–10 různých možností."""
    if not body.ess and not body.questions:
        raise HTTPException(422, "Dotazník musí mít Epworthskou škálu nebo aspoň jednu otázku.")
    used: set[str] = set()
    out = []
    for i, q in enumerate(body.questions, 1):
        link = q.linkId or f"q{i}"
        while link in used:
            link = f"q{i}-{secrets.token_hex(2)}"
        used.add(link)
        opts = [o.strip() for o in q.options if o.strip()] if q.type == "choice" else []
        if q.type == "choice" and (len(opts) < 2 or len(set(opts)) != len(opts) or any(len(o) > 80 for o in opts)):
            raise HTTPException(422, f"Otázka {i}: výběr potřebuje 2–10 různých možností (každá do 80 znaků).")
        out.append(_q(link, " ".join(q.text.split()), q.type, opts, q.required))
    return {"name": " ".join(body.name.split()), "description": body.description.strip(),
            "ess": body.ess, "body": body.body, "questions": out}


FHIR_TYPE = {"yesno": "boolean", "choice": "choice", "scale": "integer", "number": "decimal", "text": "text"}


def _resource(t: dict) -> dict:
    """Šablona jako FHIR Questionnaire. Bloky ESS a tělesné míry jsou odkazy (item typu display)."""
    items = []
    if t["ess"]:
        items.append({"linkId": "block-ess", "type": "display", "text": "Epworthská škála spavosti",
                      "definition": c.Q_ESS})
    if t["body"]:
        items.append({"linkId": "block-body", "type": "display", "text": "Výška, váha, obvody, tlak a tep"})
    for q in t["questions"]:
        it = {"linkId": q["linkId"], "text": q["text"], "type": FHIR_TYPE[q["type"]], "required": q["required"]}
        if q["options"]:
            it["answerOption"] = [{"valueString": o} for o in q["options"]]
        items.append(it)
    res = {"resourceType": "Questionnaire", "id": records.fid("qtpl", t["id"]), "url": f"{Q_CANON}/{t['id']}",
           "name": re.sub(r"[^A-Za-z0-9]", "", t["id"].title()) or "Dotaznik", "title": t["name"],
           "status": "active", "date": t["updated_at"], "description": t["description"] or None,
           "subjectType": ["Patient"], "item": items}
    return records.tag({k: v for k, v in res.items() if v is not None}, KIND, t)


TID = re.compile(r"^[a-z0-9-]{1,40}$")


def _row(tid: str) -> dict | None:
    return records.get_row("Questionnaire", records.fid("qtpl", tid)) if TID.match(tid) else None


def _custom() -> list[dict]:
    return records.rows("Questionnaire", KIND)


def get_template(tid: str | None) -> dict:
    """Šablona pro relaci tabletu. Neznámá nebo smazaná šablona = původní vstupní dotazník (pacient nečeká)."""
    tid = tid or DEFAULT_ID
    if tid == "ess":
        tid = DEFAULT_ID  # starší relace a klienti posílají questionnaire="ess"
    for p in PRESETS:
        if p["id"] == tid:
            return {**p, "builtin": True}
    try:
        row = _row(tid)
    except HTTPException:
        row = None
    return {**row, "builtin": False} if row else {**PRESETS[0], "builtin": True}


def exists(tid: str) -> bool:
    return tid in PRESET_IDS or tid == "ess" or _row(tid) is not None


def _who(request: Request) -> str | None:
    return unquote(request.headers.get("x-staff-label", "")) or request.headers.get("x-staff-user") or None


@router.get("/questionnaires")
def list_templates() -> list[dict]:
    custom = sorted(_custom(), key=lambda t: t["name"].casefold())
    return [{**p, "builtin": True} for p in PRESETS] + [{**t, "builtin": False} for t in custom]


@router.get("/questionnaires/{tid}")
def detail(tid: str) -> dict:
    t = get_template(tid)
    if t["id"] != tid and tid != "ess":
        raise HTTPException(404, "unknown_questionnaire")
    return t


def _save(tid: str, body: TemplateIn, request: Request, created_at: str | None = None) -> dict:
    now = datetime.now(UTC).isoformat(timespec="seconds")
    t = {"id": tid, **_clean(body), "created_at": created_at or now, "updated_at": now, "updated_by": _who(request)}
    records.save(_resource(t))
    return {**t, "builtin": False}


@router.post("/questionnaires", status_code=201)
def create(body: TemplateIn, request: Request) -> dict:
    return _save("v-" + secrets.token_hex(4), body, request)


@router.put("/questionnaires/{tid}")
def update(tid: str, body: TemplateIn, request: Request) -> dict:
    if tid in PRESET_IDS:
        raise HTTPException(409, "Předvolbu nejde změnit, vytvořte z ní kopii.")
    old = _row(tid)
    if not old:
        raise HTTPException(404, "unknown_questionnaire")
    return _save(tid, body, request, old.get("created_at"))


@router.delete("/questionnaires/{tid}")
def remove(tid: str) -> dict:
    if tid in PRESET_IDS:
        raise HTTPException(409, "Předvolbu nejde smazat.")
    if not _row(tid):
        raise HTTPException(404, "unknown_questionnaire")
    records.delete("Questionnaire", records.fid("qtpl", tid))
    return {"deleted": True}


# --- odpovědi na vlastní otázky

def check_answers(t: dict, given: dict) -> dict:
    """Odpovědi z tabletu podle šablony: neznámá otázka, špatný typ nebo chybějící povinná odpověď = 422."""
    qs = {q["linkId"]: q for q in t["questions"]}
    unknown = set(given) - set(qs)
    if unknown:
        raise HTTPException(422, f"Neznámá otázka: {', '.join(sorted(unknown))}")
    out: dict = {}
    for link, q in qs.items():
        v = given.get(link)
        if v is None or (isinstance(v, str) and not v.strip()):
            if q["required"]:
                raise HTTPException(422, f"Chybí odpověď: {q['text']}")
            continue
        typ = q["type"]
        ok = (typ == "yesno" and isinstance(v, bool)) or \
             (typ == "choice" and v in q["options"]) or \
             (typ == "scale" and isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= 10) or \
             (typ == "number" and isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 100000) or \
             (typ == "text" and isinstance(v, str) and len(v) <= 1000)
        if not ok:
            raise HTTPException(422, f"Neplatná odpověď: {q['text']}")
        out[link] = v.strip() if isinstance(v, str) else v
    return out


def response_resource(t: dict, patient_id: str, answers: dict, sid: str, when: str) -> dict:
    """QuestionnaireResponse s vlastními otázkami. Text otázky se ukládá s odpovědí, šablona se může změnit."""
    def value(q: dict, v):
        if q["type"] == "yesno":
            return {"valueBoolean": v}
        if q["type"] == "scale":
            return {"valueInteger": v}
        if q["type"] == "number":
            return {"valueDecimal": v}
        return {"valueString": v}

    return {"resourceType": "QuestionnaireResponse", "id": f"{patient_id}-tq-{sid}",
            "questionnaire": f"{Q_CANON}/{t['id']}", "status": "completed",
            "subject": {"reference": f"Patient/{patient_id}"}, "authored": when,
            "source": {"reference": f"Patient/{patient_id}"},
            "extension": [{"url": f"{c.BASE}/StructureDefinition/questionnaire-title", "valueString": t["name"]}],
            "item": [{"linkId": q["linkId"], "text": q["text"], "answer": [value(q, answers[q["linkId"]])]}
                     for q in t["questions"] if q["linkId"] in answers]}


def is_tablet_response(qr: dict) -> bool:
    return (qr.get("questionnaire") or "").startswith(Q_CANON + "/")


def answer_text(item: dict) -> str | None:
    a = (item.get("answer") or [{}])[0]
    if "valueBoolean" in a:
        return "ano" if a["valueBoolean"] else "ne"
    for k in ("valueInteger", "valueDecimal"):
        if k in a:
            return f"{a[k]:g}".replace(".", ",") if isinstance(a[k], float) else str(a[k])
    return a.get("valueString")
