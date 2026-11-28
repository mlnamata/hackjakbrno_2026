"""Pacienti, varování a analytika nad snímkem FHIR dat (docs/04 §5.3, §5.4, §5.8)."""

from __future__ import annotations

import re
import unicodedata
from datetime import date

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app import store
from app.connectors import nis_directory, registry
from app.domain import ess, mpi
from app.fhir import codes as c
from app.routers import questionnaires as tq
from app.routers.analytics import time_saved_endpoint
from app.routers.kiosk import QUESTIONNAIRE
from app.routers.precheck import COMPONENTS, PROBLEMS
from app.services import datastore, imports, intake
from app.services.patient_view import ANTHRO, PatientView, code_of, is_ess_response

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
    rc: str | None = None
    ref: int | None = None  # řádek kmenového registru (GET /nis/directory), RČ do UI nikdy nejde celé


@router.post("/patients")
def intake_patient(body: IntakeIn) -> dict:
    """Příjem pacienta podle RČ z aktivního NIS (existující se najde přes MPI, nový se založí)."""
    rc = body.rc
    if rc is None and body.ref is not None:
        rows = nis_directory.DIRECTORY
        if not 0 <= body.ref < len(rows):
            raise HTTPException(404, "not_in_nis")
        rc = rows[body.ref]["rc"]
    if not rc:
        raise HTTPException(422, "invalid_rc")
    try:
        return intake.intake(rc)
    except intake.IntakeError as e:
        raise HTTPException(e.status, e.code) from e


@router.get("/nis/directory")
def nis_directory_list() -> dict:
    """Kmenový registr aktivního NIS (simulátor, fiktivní osoby) se jménem a RČ; u každého, zda už je v ClinicFlow."""
    known = imports.known_identities()
    rows = []
    for i, p in enumerate(nis_directory.DIRECTORY):
        m = mpi.match(mpi.Identity(rc=p["rc"], name=f"{p['family']} {p['given']}",
                                   birth_date=date.fromisoformat(p["birth_date"])), known)
        pid = m.patient_id or (store.get_intake(intake._rc_hash(p["rc"])) or {}).get("patient_id")
        rows.append({"ref": i, "name": f"{p['given']} {p['family']}", "birth_date": p["birth_date"],
                     "birth_year": int(p["birth_date"][:4]), "sex": p["sex"], "insurer": p["insurer"],
                     "rc": f"{p['rc'][:6]}/{p['rc'][6:]}", "patient_id": pid})
    return {"source": registry.get_active_id(), "patients": rows}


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


_DATE_RE = re.compile(r"\b(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\b|\b(\d{4})-(\d{2})-(\d{2})\b")
_SEX = {"zena": "female", "zeny": "female", "f": "female", "muz": "male", "muzi": "male", "m": "male"}
_FIELD_CS = {"id": "ID", "family": "příjmení", "given": "jméno", "rc": "rodné číslo", "birth": "datum narození",
             "year": "rok narození", "dg": "diagnóza", "sex": "pohlaví", "device": "přístroj"}


def _parse_dates(q: str) -> tuple[list[str], str]:
    """Data narození v dotazu (1. 3. 1954, 01.03.1954, 1954-03-01) → ISO; zbytek dotazu bez nich."""
    found = []
    for m in _DATE_RE.finditer(q):
        d, mo, y = (m.group(1), m.group(2), m.group(3)) if m.group(3) else (m.group(6), m.group(5), m.group(4))
        found.append(f"{y}-{int(mo):02d}-{int(d):02d}")
    return found, _DATE_RE.sub(" ", q)


def _pid_number(token: str) -> int | None:
    """„S001“, „s1“, „001“, „1“ → 1 (číslo pacienta); jinak None."""
    t = token[1:] if token[:1] in ("s", "S") else token
    return int(t) if t.isdigit() and 0 < len(t) <= 3 else None


class _Searchable:
    """Pole pacienta, ve kterých rychlé hledání hledá (bez diakritiky)."""

    def __init__(self, v: PatientView):
        p = v.p
        name = (p.get("name") or [{}])[0]
        self.v, self.family, self.given = v, _fold(name.get("family")), _fold(" ".join(name.get("given", [])))
        self.rc = next((i["value"] for i in p.get("identifier", []) if i.get("system") == c.RCIS), "")
        self.birth = p.get("birthDate") or ""
        self.sex = p.get("gender")
        self.num = int(v.id[1:]) if v.id[1:].isdigit() else None
        conds = v.r.get("Condition", [])
        self.dg_codes = [_fold(x["code"]["coding"][0].get("code")) for x in conds]
        self.dg_text = " ".join(_fold(x["code"].get("text")) for x in conds)
        dev = (v.r.get("Device") or [None])[0]
        model = (dev.get("deviceName") or [{}])[0].get("name", "") if dev else ""
        self.device = f"{dev.get('manufacturer') or ''} {model}".strip() if dev else None

    def match(self, token: str) -> str | None:
        """Pole, ve kterém token sedí (první shoda), nebo None."""
        t = _fold(token).strip(".,;")
        if not t:
            return "id"
        digits = "".join(ch for ch in t if ch.isdigit())
        n = _pid_number(t)
        if n is not None and n == self.num:
            return "id"
        if t[:1] == "s" and t[1:].isdigit() and self.v.id.casefold().startswith(t):
            return "id"
        if len(digits) == 4 and digits == t and self.birth[:4] == digits:
            return "year"
        if len(digits) >= 4 and set(t) <= set("0123456789/ ") and self.rc.startswith(digits):
            return "rc"
        if t.isdigit():
            return None
        if self.family.startswith(t):
            return "family"
        if any(g.startswith(t) for g in self.given.split()):
            return "given"
        if t in _SEX and self.sex == _SEX[t]:
            return "sex"
        if any(code.startswith(t) for code in self.dg_codes) or (len(t) >= 3 and t in self.dg_text):
            return "dg"
        if self.device and len(t) >= 3 and t in _fold(self.device):
            return "device"
        return None


@router.get("/patients/lookup")
def lookup_patients(q: str = "", family: str = "", given: str = "", rc: str = "", birth_date: str = "",
                    pid: str = "", limit: int = Query(200, ge=1, le=500)) -> list[dict]:
    """Vyhledání pacienta v lokálním registru (MPI nad FHIR Patient). Hledá podle jména, RČ, data narození,
    ID, diagnózy, pohlaví nebo přístroje, ale **vrací jen pseudonym a masku** (iniciály, rok narození, RČ bez
    koncovky), viz AGENTS.md §3. `q` = rychlé hledání: více slov se kombinuje (např. „Hrubá Alena“,
    „Novák 1956“, „žena G47.3“, „1. 3. 1954“). Bez kritérií vrací všechny (do `limit`)."""
    dates, rest = _parse_dates(q.strip())
    rest = re.sub(r"\b(\d{6})\s*/?\s*(\d{3,4})\b", r"\1\2", rest)  # RČ s lomítkem nebo mezerou = jeden token
    tokens = rest.split()
    rc_n = "".join(ch for ch in rc if ch.isdigit())
    pid_q = pid.strip()
    views, _ = _views()
    out = []
    for v in views:
        s = _Searchable(v)
        if pid_q and not (_pid_number(pid_q) == s.num or v.id.casefold().startswith(pid_q.casefold())):
            continue
        if family and not s.family.startswith(_fold(family.strip())):
            continue
        if given and not any(g.startswith(_fold(given.strip())) for g in s.given.split()):
            continue
        if rc_n and not s.rc.startswith(rc_n):
            continue
        if birth_date and s.birth != birth_date.strip():
            continue
        if any(d != s.birth for d in dates):
            continue
        fields = [s.match(t) for t in tokens]
        if None in fields:
            continue
        row = v.row()
        top = min((a["severity"] for a in row["alerts"]), key=["high", "medium", "low"].index, default=None)
        out.append({"id": v.id, "display": v.display,
                    "name": v.name, "rc": v.rc, "birth_date": s.birth or None,
                    "birth_year": int(s.birth[:4]) if s.birth else None,
                    "sex": row["sex"], "age": row["age"],
                    "dg": row["dg"], "severity": row["severity"], "on_pap": row["on_pap"],
                    "device": s.device, "adherence_30d_pct": row["adherence_30d_pct"],
                    "adherence_category": row["adherence_category"], "ess_last": row["ess_last"],
                    "alerts": len(row["alerts"]), "alerts_top": top, "next_visit": row["next_visit"],
                    "matched": sorted({_FIELD_CS[f] for f in fields if f != "id" or tokens}
                                      | ({"datum narození"} if dates else set())),
                    "_rank": 0 if "id" in fields or "rc" in fields else 1})
    out.sort(key=lambda h: h.pop("_rank"))  # přesná shoda ID nebo RČ nahoře, jinak pořadí podle ID
    return out[:limit]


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
    for qr in filter(is_ess_response, v.r.get("QuestionnaireResponse", [])):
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
    for qr in filter(tq.is_tablet_response, v.r.get("QuestionnaireResponse", [])):  # vlastní otázky varianty
        title = next((e["valueString"] for e in qr.get("extension", []) if e["url"].endswith("/questionnaire-title")),
                     "Dotazník z tabletu")
        out.append({"id": qr["id"], "kind": "custom", "title": title, "date": qr.get("authored", ""),
                    "total": None, "label": None,
                    "answers": [{"link_id": i["linkId"], "text": i.get("text", ""), "value": tq.answer_text(i)}
                                for i in qr.get("item", [])]})
    for p in store.list_prechecks(pid):
        pl = p["payload"]
        out.append({"id": f"precheck-{p['id']}", "kind": "precheck", "title": "Dotazník před kontrolou",
                    "date": p["submitted_at"], "total": pl.get("ess_total"), "label": pl.get("ess_label"),
                    "visit_date": p.get("visit_date"),
                    "problems": [PROBLEMS.get(x, x) for x in pl.get("problems", [])],
                    "components": [COMPONENTS.get(x, x) for x in pl.get("components", [])], "note": pl.get("note")})
    return sorted(out, key=lambda q: q["date"] or "", reverse=True)


def _app_out(pid: str, info: dict) -> dict:
    return {"patient_id": pid, "token": info["token"], "url": f"/pacient/{info['token']}",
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
