"""FHIR buildery pro varování a notifikace (docs/05 §2–3, §4.4).

- aktivní stav pacienta (non_use, low_adherence, …) → `Flag`
- nesoulad dat z importu (data_mismatch, tst_mismatch) → `DetectedIssue`
- notifikace pacientovi → `Communication`
Pravidla (kdy varování vzniká) jsou v app/domain/alerts.py, tady je jen tvar FHIR.
"""

from __future__ import annotations

import json
from datetime import UTC, date, datetime

from app.fhir import codes as c

ALERT_DISPLAY = {
    "non_use": "Nepoužívání přístroje",
    "low_adherence": "Nízká adherence k PAP",
    "residual_ahi": "Vysoké reziduální AHI",
    "high_leak": "Vysoký únik",
    "ess_worse": "Zhoršení ESS",
    "entitlement_due": "Nárok na komponenty",
    "visit_due": "Blíží se kontrola",
    "missing_data": "Chybí data z cloudu",
    "data_mismatch": "Nesoulad v datech",
}
SEVERITIES = ("high", "medium", "low")
_DI_SEVERITY = {"high": "high", "medium": "moderate", "low": "low"}  # DetectedIssue.severity (FHIR value set)


def alert_id(patient_id: str, code: str, day: date) -> str:
    return f"{patient_id}-alert-{code.replace('_', '-')}-{day.strftime('%Y%m%d')}"  # FHIR ID nesmí mít „_“


def _coding(code: str) -> dict:
    if code not in ALERT_DISPLAY:
        raise ValueError(f"Neznámý kód varování: {code}")
    return {"system": c.CS_ALERT, "code": code, "display": ALERT_DISPLAY[code]}


def _ext(severity: str, evidence: dict | None) -> list[dict]:
    if severity not in SEVERITIES:
        raise ValueError(f"Neplatná závažnost: {severity}")
    ext = [{"url": c.EXT_ALERT_SEVERITY, "valueCode": severity}]
    if evidence:
        ext.append({"url": c.EXT_ALERT_EVIDENCE, "valueString": json.dumps(evidence, ensure_ascii=False)})
    return ext


def flag(patient_id: str, code: str, severity: str, text: str, evidence: dict | None = None,
         day: date | None = None) -> dict:
    day = day or datetime.now(UTC).date()
    return {
        "resourceType": "Flag",
        "id": alert_id(patient_id, code, day),
        "extension": _ext(severity, evidence),
        "status": "active",
        "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/flag-category",
                                  "code": "clinical", "display": "Clinical"}]}],
        "code": {"coding": [_coding(code)], "text": text},
        "subject": {"reference": f"Patient/{patient_id}"},
        "period": {"start": day.isoformat()},
    }


def acknowledge(resource: dict, by: str, note: str | None = None, when: datetime | None = None) -> dict:
    """Potvrzení lékařem: Flag → inactive (zůstává v historii), DetectedIssue → final. Vrací kopii."""
    when = when or datetime.now(UTC)
    out = json.loads(json.dumps(resource))
    out["status"] = "inactive" if out["resourceType"] == "Flag" else "final"
    if out["resourceType"] == "Flag":
        out.setdefault("period", {})["end"] = when.date().isoformat()
    ack = {"url": c.EXT_ALERT_ACK, "extension": [{"url": "by", "valueString": by},
                                                 {"url": "at", "valueDateTime": when.isoformat(timespec="seconds")}]}
    if note:
        ack["extension"].append({"url": "note", "valueString": note})
    out.setdefault("extension", []).append(ack)
    return out


def detected_issue(patient_id: str, text: str, severity: str = "medium", implicated: list[str] | None = None,
                   evidence: dict | None = None, day: date | None = None, code: str = "data_mismatch",
                   issue_id: str | None = None) -> dict:
    """Nesoulad v datech (např. TST ≠ součet stadií). Ukázat lékaři, nikdy neopravovat potichu."""
    day = day or datetime.now(UTC).date()
    di = {
        "resourceType": "DetectedIssue",
        "id": issue_id or alert_id(patient_id, code, day),
        "extension": _ext(severity, evidence),
        "status": "preliminary",
        "code": {"coding": [_coding(code)]},
        "severity": _DI_SEVERITY[severity],
        "patient": {"reference": f"Patient/{patient_id}"},
        "identifiedDateTime": day.isoformat(),
        "detail": text,
    }
    if implicated:
        di["implicated"] = [{"reference": r} for r in implicated]
    return di


def notification(patient_id: str, text: str, when: datetime | None = None, medium: str = "app",
                 about: str | None = None) -> dict:
    """Notifikace pacientovi (pacientská aplikace / simulovaná SMS). `about` = reference na Flag."""
    when = when or datetime.now(UTC)
    if medium not in ("app", "sms"):
        raise ValueError(f"Neplatné médium: {medium}")
    com = {
        "resourceType": "Communication",
        "id": f"{patient_id}-notif-{when.strftime('%Y%m%d%H%M%S')}",
        "status": "completed",
        "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/communication-category",
                                  "code": "reminder"}]}],
        "medium": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/v3-ParticipationMode",
                                "code": "ELECTRONIC" if medium == "app" else "SMSWRIT"}], "text": medium}],
        "subject": {"reference": f"Patient/{patient_id}"},
        "recipient": [{"reference": f"Patient/{patient_id}"}],
        "sent": when.isoformat(timespec="seconds"),
        "payload": [{"contentString": text}],
    }
    if about:
        com["about"] = [{"reference": about}]
    return com
