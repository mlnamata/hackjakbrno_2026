"""Pacienti, varování a analytika nad snímkem FHIR dat (docs/04 §5.3, §5.4, §5.8)."""

from __future__ import annotations

import unicodedata

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app import store
from app.domain import ess
from app.fhir import codes as c
from app.routers.analytics import time_saved_endpoint
from app.routers.kiosk import QUESTIONNAIRE
from app.routers.precheck import COMPONENTS, PROBLEMS
from app.services import datastore, intake
from app.services.patient_view import ANTHRO, PatientView, code_of

router = APIRouter(tags=["patients"])


def _views() -> tuple[list[PatientView], str]:
    data = datastore.snapshot()
    today = datastore.demo_today(data)
    return [PatientView(res, today) for _, res in sorted(data.items())], today.isoformat()


def _view(pid: str) -> PatientView:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    return PatientView(data[pid], datastore.demo_today(data))


class IntakeIn(BaseModel):
    rc: str


@router.post("/patients")
def intake_patient(body: IntakeIn) -> dict:
    """Příjem pacienta podle RČ z aktivního NIS (existující se najde přes MPI, nový se založí)."""
    try:
        return intake.intake(body.rc)
    except intake.IntakeError as e:
        raise HTTPException(e.status, e.code) from e


class DrivingIn(BaseModel):
    status: str  # none | b | professional


@router.get("/patients/{pid}/driving")
def get_driving(pid: str) -> dict:
    _view(pid)
    return {"patient_id": pid, "status": store.get_attr(pid, "driving") or "unknown"}


@router.put("/patients/{pid}/driving")
def put_driving(pid: str, body: DrivingIn) -> dict:
    """Řízení vozidla (žádné / skupina B / profesionální řidič) pro pravidlo `driving_risk`."""
    _view(pid)
    if body.status not in ("none", "b", "professional", "unknown"):
        raise HTTPException(422, "invalid_status")
    store.set_attr(pid, "driving", None if body.status == "unknown" else body.status)
    return {"patient_id": pid, "status": body.status}


@router.get("/patients")
def list_patients(q: str = "", severity: str = "", adherence: str = "", has_alerts: bool = False,
                  new_on_pap: bool = False) -> list[dict]:
    views, _ = _views()
    rows = [v.row() for v in views]
    if q:
        rows = [r for r in rows if q.lower() in r["display"].lower()]
    if severity:
        rows = [r for r in rows if r["severity"] == severity]
    if adherence:
        rows = [r for r in rows if r["adherence_category"] == adherence]
    if has_alerts:
        rows = [r for r in rows if r["alerts"]]
    if new_on_pap:
        rows = [r for r in rows if r["new_on_pap"]]
    return rows


def _fold(text: str | None) -> str:
    """Porovnání bez diakritiky a velikosti písmen (Horák = horak)."""
    return "".join(ch for ch in unicodedata.normalize("NFKD", text or "") if not unicodedata.combining(ch)).casefold()


@router.get("/patients/lookup")
def lookup_patients(q: str = "", family: str = "", given: str = "", rc: str = "", birth_date: str = "",
                    pid: str = "", limit: int = Query(200, ge=1, le=500)) -> list[dict]:
    """Vyhledání pacienta v lokálním registru (MPI nad FHIR Patient). Hledá podle jména, RČ, data narození
    nebo pseudonymu, ale **vrací jen pseudonym a masku** (iniciály, rok narození, RČ bez koncovky), viz AGENTS.md §3.
    `q` = rychlé hledání: číslice → RČ, „S…“ → pseudonym, jinak příjmení. Bez kritérií vrací všechny (do `limit`)."""
    q = q.strip()
    if q:
        digits = "".join(ch for ch in q if ch.isdigit())
        if digits and len(digits) >= 4 and not q[:1].isalpha():
            rc = rc or digits
        elif len(q) <= 5 and q[:1].upper() == "S" and q[1:].isdigit():
            pid = pid or q
        else:
            family = family or q
    # bez kritérií = všichni pacienti z databáze (pop-up je ukáže hned po otevření, hledání je pak zužuje)
    rc_n = "".join(ch for ch in rc if ch.isdigit())
    views, _ = _views()
    out = []
    for v in views:
        p = v.p
        name = (p.get("name") or [{}])[0]
        fam, giv = name.get("family", ""), " ".join(name.get("given", []))
        prc = next((i["value"] for i in p.get("identifier", []) if i.get("system") == c.RCIS), "")
        if pid and not v.id.upper().startswith(pid.strip().upper()):
            continue
        if family and not _fold(fam).startswith(_fold(family.strip())):
            continue
        if given and not _fold(giv).startswith(_fold(given.strip())):
            continue
        if rc_n and not prc.startswith(rc_n):
            continue
        if birth_date and p.get("birthDate") != birth_date.strip():
            continue
        out.append({"id": v.id, "display": v.display,
                    "initials": f"{(giv or ' ')[0]}. {(fam or ' ')[0]}.".strip(),
                    "birth_year": int(p["birthDate"][:4]) if p.get("birthDate") else None,
                    "rc_masked": f"{prc[:6]}/****" if prc else None,
                    "dg": v.row().get("dg"), "on_pap": bool(v.issued)})
        if len(out) >= limit:
            break
    return out


@router.get("/patients/{pid}")
def patient_detail(pid: str) -> dict:
    return _view(pid).detail()


ESS_TEXT = {i["linkId"]: i["text"] for i in QUESTIONNAIRE["item"]}


@router.get("/patients/{pid}/questionnaires")
def patient_questionnaires(pid: str) -> list[dict]:
    """Dotazníky ve složce pacienta (nejnovější první): ESS z tabletu, telefonu nebo aplikace s odpověďmi na každou
    otázku a antropometrií změřenou ve stejný okamžik, a předkontrolní dotazníky (potíže, komponenty)."""
    v = _view(pid)
    obs_at: dict[str, dict] = {}
    for o in v.r.get("Observation", []):
        key = ANTHRO.get(code_of(o))
        if key and "valueQuantity" in o:
            obs_at.setdefault(o["effectiveDateTime"][:16], {})[key] = o["valueQuantity"]["value"]
    out = []
    for qr in v.r.get("QuestionnaireResponse", []):
        answers = {i["linkId"]: i["answer"][0].get("valueInteger") for i in qr.get("item", []) if i.get("answer")}
        items = {k: a for k, a in answers.items() if k in ESS_TEXT and k != "ess-total" and a is not None}
        try:
            res = ess.score(items)
            total, label = res.total, res.label
        except ValueError:  # neúplné odpovědi: celkové skóre jen z uloženého součtu
            total, label = answers.get("ess-total"), None
        when = qr.get("authored", "")
        out.append({"id": qr["id"], "kind": "ess", "title": "Epworthská škála spavosti (ESS)", "date": when,
                    "total": total, "label": label,
                    "items": [{"link_id": k, "text": ESS_TEXT[k], "value": items.get(k)} for k in ESS_TEXT
                              if k != "ess-total"],
                    "anthropometry": obs_at.get(when[:16])})
    for p in store.list_prechecks(pid):
        pl = p["payload"]
        out.append({"id": f"precheck-{p['id']}", "kind": "precheck", "title": "Dotazník před kontrolou",
                    "date": p["submitted_at"], "total": pl.get("ess_total"), "label": pl.get("ess_label"),
                    "visit_date": p.get("visit_date"),
                    "problems": [PROBLEMS.get(x, x) for x in pl.get("problems", [])],
                    "components": [COMPONENTS.get(x, x) for x in pl.get("components", [])], "note": pl.get("note")})
    return sorted(out, key=lambda q: q["date"] or "", reverse=True)


def _app_out(pid: str, info: dict) -> dict:
    return {"patient_id": pid, "token": info["token"], "url": f"/aplikace/{info['token']}",
            "created_at": info["created_at"]}


@router.get("/patients/{pid}/app")
def patient_app_link(pid: str) -> dict:
    """Odkaz pacienta do mobilní aplikace pro QR kód (#68). Při prvním zobrazení se vydá, pak je stále stejný."""
    _view(pid)
    return _app_out(pid, store.app_token_info(pid))


@router.post("/patients/{pid}/app/rotate")
def patient_app_rotate(pid: str) -> dict:
    """Vydat nový odkaz (ztracený telefon): dosavadní odkazy pacienta okamžitě přestanou platit."""
    _view(pid)
    return _app_out(pid, store.rotate_app_token(pid))


@router.get("/patients/{pid}/timeline")
def patient_timeline(pid: str) -> list[dict]:
    return _view(pid).timeline()


@router.get("/patients/{pid}/observations")
def patient_observations(pid: str, code: str = "ess-total,ahi,bmi") -> dict:
    return _view(pid).observations([c.strip() for c in code.split(",") if c.strip()])


@router.get("/patients/{pid}/pap/nightly")
def pap_nightly(pid: str, days: int = Query(90, ge=1, le=730)) -> list[dict]:
    return _view(pid).nightly(days)


@router.get("/patients/{pid}/pap/summary")
def pap_summary(pid: str, days: int = Query(30, ge=1, le=730)) -> dict:
    s = _view(pid).pap_summary(days)
    if s is None:
        raise HTTPException(404, "no_pap_therapy")
    return s


@router.get("/alerts")
def list_alerts(status: str = "open") -> list[dict]:
    views, _ = _views()
    acks = store.alert_acks()
    out = []
    for v in views:
        for a in v.alerts():
            if a["id"] in acks:
                a["status"] = "acknowledged"
                a["acknowledged_at"] = acks[a["id"]]["acked_at"]
                a["note"] = acks[a["id"]]["note"]
            if status == "all" or a["status"] == status:
                out.append(a)
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(out, key=lambda a: (order[a["severity"]], a["patient_id"]))


class AckIn(BaseModel):
    note: str | None = None


@router.post("/alerts/{alert_id}/ack")
def ack_alert(alert_id: str, body: AckIn) -> dict:
    """Potvrzení varování: zůstává v historii se stavem acknowledged (nic nemizí)."""
    at = store.ack_alert(alert_id, body.note)
    return {"id": alert_id, "status": "acknowledged", "acknowledged_at": at, "note": body.note}


@router.get("/analytics/overview")
def analytics_overview() -> dict:
    views, today = _views()
    rows = [v.row() for v in views]
    sev = {k: sum(1 for r in rows if r["severity"] == k) for k in ("mild", "moderate", "severe")}
    adh = {k: sum(1 for r in rows if r["adherence_category"] == k) for k in ("good", "risk", "poor")}
    deltas = [r["ess_delta"] for r in rows if r["ess_delta"] is not None]
    return {"today": today, "patients": len(rows), "on_pap": sum(r["on_pap"] for r in rows),
            "new_on_pap": sum(r["new_on_pap"] for r in rows), "severity": sev, "adherence": adh,
            "ess_mean_change": round(sum(deltas) / len(deltas), 1) if deltas else None,
            "open_alerts": sum(len(r["alerts"]) for r in rows),
            "minutes_saved_estimate": time_saved_endpoint("all")["minutes"]}  # #46, docs/05 §4.8
