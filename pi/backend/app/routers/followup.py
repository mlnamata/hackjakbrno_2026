"""Průběžné dotazníky mezi kontrolami (docs/29, app/domain/followup.py).

GET  /patients/{pid}/followup        roční průběh: kola, ESS, adherence, reziduální AHI, nálezy, další kolo
POST /patients/{pid}/followup/send   poslat pacientovi odkaz na dotazník hned (mimo plán)
Plánované SMS posílá `dispatch_followups` v rámci POST /notifications/dispatch.
"""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, HTTPException

from app import store
from app.config import get_settings
from app.domain import followup as fu
from app.domain.sleep import adherence
from app.services import datastore, sms
from app.services.patient_view import PatientView, comp

router = APIRouter(tags=["followup"])
STAGE = "followup"
TEXT = ("SomnoFlow: prosíme o vyplnění krátkého dotazníku o spánku (2 minuty). Lékař tak uvidí, jak se vám daří "
        "mezi kontrolami: {link}")


def _view(pid: str) -> PatientView:
    data = datastore.snapshot()
    if pid not in data:
        raise HTTPException(404, "patient_not_found")
    return PatientView(data[pid], datastore.demo_today(data))


def _ess(v: PatientView) -> list[tuple[date, int]]:
    return [(date.fromisoformat(o["effectiveDateTime"][:10]), o["valueInteger"]) for o in v.ess]


def _window_stats(v: PatientView, until: date) -> dict:
    """Adherence a reziduální AHI za 30 nocí před datem (jen od výdeje přístroje)."""
    start = max(until - timedelta(days=30), v.issued) if v.issued else None
    if not start or start >= until:
        return {"adherence_pct": None, "ahi": None}
    days = [start + timedelta(days=i) for i in range((until - start).days)]
    if not any(d.isoformat() in v.night_by_day for d in days):
        return {"adherence_pct": None, "ahi": None}  # data z přístroje za to období nemáme: „údaj chybí“, ne 0 %
    a = adherence([v.usage(d) for d in days])
    ahi = [x for x in (comp(v.night_by_day[d.isoformat()], "pap-ahi") for d in days
                       if d.isoformat() in v.night_by_day and v.usage(d)) if x is not None]
    return {"adherence_pct": a.pct_ge4h, "ahi": round(sum(ahi) / len(ahi), 1) if ahi else None}


def _rounds(v: PatientView) -> tuple[list[fu.Round], dict[str, str]]:
    sent = store.notification_episodes(v.id, STAGE)
    dates = fu.round_dates(v.issued, v.today, get_settings().followup_interval_days)
    return fu.assign(dates, _ess(v), get_settings().followup_interval_days, set(sent)), sent


def overview(v: PatientView) -> dict:
    interval = get_settings().followup_interval_days
    rounds, sent = _rounds(v)
    stats = {r.due.isoformat(): _window_stats(v, r.ess_date or r.due) for r in rounds}
    nv = v.next_visit()
    nxt = (rounds[-1].due if rounds else v.issued) + timedelta(days=interval) if v.issued and interval > 0 else None
    year_ago = v.today - timedelta(days=fu.YEAR)
    return {
        "patient_id": v.id, "interval_days": interval, "enabled": interval > 0 and v.issued is not None,
        "therapy_start": v.issued.isoformat() if v.issued else None, "next_round": nxt.isoformat() if nxt else None,
        "next_visit": nv,
        "rounds": [{"due": r.due.isoformat(), "sent_at": sent.get(r.due.isoformat()),
                    "ess": r.ess, "ess_date": r.ess_date.isoformat() if r.ess_date else None,
                    "status": "answered" if r.ess is not None else "open" if i == len(rounds) - 1 else "missed",
                    **stats[r.due.isoformat()]} for i, r in enumerate(rounds)],
        # všechna ESS za rok (i z kontrol a tabletu), ať lékař vidí celý průběh
        "ess_year": [{"date": d.isoformat(), "score": s} for d, s in _ess(v) if d >= year_ago],
        "findings": fu.findings(rounds, {k: x["adherence_pct"] for k, x in stats.items()}),
    }


@router.get("/patients/{pid}/followup")
def get_followup(pid: str) -> dict:
    return overview(_view(pid))


def _link(pid: str) -> str:
    base = get_settings().public_base_url.rstrip("/")
    return f"{base}/aplikace/{store.get_or_create_app_token(pid)}"


def _send(v: PatientView, episode: str) -> dict:
    text = TEXT.format(link=_link(v.id))
    r = sms.send_to_patient(v.id, v.display, text, f"{v.id}-followup-{episode}")
    if r.ok:
        store.log_notification(v.id, STAGE, episode, r.provider)
    return {"patient_id": v.id, "patient_display": v.display, "round": episode, "status": r.status,
            "provider": r.provider, "text": text}


@router.post("/patients/{pid}/followup/send")
def send_now(pid: str) -> dict:
    """Odkaz na dotazník hned (lékař chce data dřív). Bez telefonu se souhlasem vrátí 409 no_contact."""
    v = _view(pid)
    if not get_settings().public_base_url:
        raise HTTPException(503, "public_base_url_missing")
    rounds, _ = _rounds(v)
    episode = rounds[-1].due.isoformat() if rounds and rounds[-1].ess is None else f"manual-{v.today.isoformat()}"
    out = _send(v, episode)
    if out["status"] == "no_contact":
        raise HTTPException(409, "no_contact")
    return out


def dispatch_followups(data: dict, today: date) -> list[dict]:
    """Plánované SMS: každému pacientovi na PAP jednou za kolo, jen když kolo ještě nemá ESS a kontrola není blízko."""
    s = get_settings()
    if s.followup_interval_days <= 0 or not s.public_base_url:
        return []
    out = []
    for _pid, res in sorted(data.items()):
        v = PatientView(res, today)
        if not v.issued:
            continue
        rounds, _ = _rounds(v)
        nv = v.next_visit()
        r = fu.due_now(rounds, today, date.fromisoformat(nv) if nv else None)
        if r:
            out.append(_send(v, r.due.isoformat()))
    return out
