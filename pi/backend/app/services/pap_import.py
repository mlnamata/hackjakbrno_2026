"""Import nočních dat PAP (#26): CSV → náhled (adherence, VZP kód, nároky) → potvrzení → FHIR noci + Provenance.

Noc = Observation `{pid}-papnight-{yyyymmdd}` (docs/05 §2) se stejnými komponentami jako syntetická data,
takže import přepíše / doplní noci idempotentně a dashboard je hned vidí.
"""

from __future__ import annotations

import secrets
from datetime import UTC, date, datetime

from app import store
from app.domain import cz, mpi
from app.domain.sleep import adherence, component_entitlements, vzp_signal_code
from app.fhir import codes as c
from app.importers import pap
from app.services import datastore

COMPONENTS = [("usage_h", "pap-usage", "Užití za noc", "h"), ("ahi", "pap-ahi", "Reziduální AHI", "/h"),
              ("leak_p95", "pap-leak-p95", "Únik P95", "L/min"),
              ("leak_median", "pap-leak-median", "Únik medián", "L/min"),
              ("pressure_median", "pap-pressure-median", "Tlak medián", "cm[H2O]"),
              ("pressure_p90", "pap-pressure-p90", "Tlak P90", "cm[H2O]")]


def summary(nights: list[dict], device_issued: date | None, today: date, attends: bool | None = None) -> dict:
    a = adherence([n["usage_h"] for n in nights])
    used = [n for n in nights if n["usage_h"]]

    def avg(k: str) -> float | None:
        vals = [n[k] for n in used if n.get(k) is not None]
        return round(sum(vals) / len(vals), 1) if vals else None

    code, text = vzp_signal_code(attends, a.compliant)
    return {"nights_total": a.nights_total, "nights_used": a.nights_used, "nights_ge4h": a.nights_ge4h,
            "pct_ge4h": a.pct_ge4h, "category": a.category, "avg_usage_h_all": a.avg_usage_h_all,
            "avg_usage_h_used": a.avg_usage_h_used, "ahi_mean": avg("ahi"), "leak_p95_l_min": avg("leak_p95"),
            "pressure_median_cmh2o": avg("pressure_median"), "vzp_code": {"code": code, "text": text},
            "entitlements": component_entitlements(device_issued, {}, today) if device_issued else None}


def from_report(rs: dict, device_issued: date | None, today: date, attends: bool | None = None) -> dict:
    """Souhrn z PDF reportu (bez nocí) ve stejném tvaru jako summary(); co report neuvádí, je None."""
    pct = rs.get("pct_ge4h")
    if pct is None:
        raise ValueError("Report neuvádí podíl nocí ≥ 4 h: adherenci nelze spočítat.")
    category = "good" if pct >= 70 else "risk" if pct >= 50 else "poor"
    code, text = vzp_signal_code(attends, pct >= 70)
    return {"nights_total": None, "nights_used": None, "nights_ge4h": None, "pct_ge4h": pct, "category": category,
            "avg_usage_h_all": rs.get("avg_usage_h_all"), "avg_usage_h_used": None, "ahi_mean": rs.get("ahi_mean"),
            "leak_p95_l_min": rs.get("leak_p95_l_min"), "pressure_median_cmh2o": rs.get("pressure_median_cmh2o"),
            "vzp_code": {"code": code, "text": text},
            "entitlements": component_entitlements(device_issued, {}, today) if device_issued else None}


def create_preview(kind: str, filename: str, data: bytes, patient_id: str | None,
                   identities: dict[str, mpi.Identity]) -> dict:
    p = pap.parse(kind, data)
    if not p.nights and not p.report_summary:
        raise ValueError("Soubor neobsahuje žádné noci")
    bd = p.identity.get("birth_date")
    m = mpi.match(mpi.Identity(rc=p.identity.get("rc"), name=p.identity.get("name"),
                               birth_date=date.fromisoformat(bd) if bd else None), identities)
    pid = patient_id or m.patient_id
    snap = datastore.snapshot()
    dus = snap.get(pid or "", {}).get("DeviceUseStatement", [])
    issued = date.fromisoformat(dus[0]["timingPeriod"]["start"][:10]) if dus else None
    today = datastore.demo_today(snap)
    attends = None  # pacient neznámý = doklad o kontrolách chybí; pravidlo shodné s PatientView.vzp
    if pid in snap:
        ctrl = [date.fromisoformat(e["period"]["start"][:10]) for e in snap[pid].get("Encounter", [])
                if "kontrola" in e["type"][0]["text"].lower()]
        attends = any((today - d).days <= 400 for d in ctrl) or bool(issued and (today - issued).days <= 400)
    if p.nights:
        s = summary(p.nights, issued, datastore.demo_today(snap), attends)
        first, last = p.nights[0]["date"], p.nights[-1]["date"]
    else:  # jen souhrn z PDF reportu (OCR)
        s = from_report(p.report_summary, issued, datastore.demo_today(snap), attends)
        first, last = (p.period or {}).get("from"), (p.period or {}).get("to") or datastore.demo_today(snap).isoformat()
    period = f"{cz.day(first)} – {cz.day(last)}" if first else "období neuvedeno"
    tables = [{"key": "pap_souhrn", "title": f"Souhrn terapie {period}",
               "columns": ["Položka", "Hodnota"],
               "rows": [["Nocí v období", s["nights_total"] or "údaj chybí"],
                        ["Použito", s["nights_used"] or "údaj chybí"],
                        ["Nocí ≥ 4 h", f"{s['nights_ge4h'] or '–'} ({s['pct_ge4h']} %)"],
                        ["Průměrné užití (všechny noci)", f"{s['avg_usage_h_all']} h"],
                        ["Reziduální AHI průměr", s["ahi_mean"]], ["Únik P95 průměr (l/min)", s["leak_p95_l_min"]],
                        ["Tlak medián (cm H2O)", s["pressure_median_cmh2o"]],
                        ["Signální kód VZP (návrh)", f"{s['vzp_code']['code']} {s['vzp_code']['text']}"]]},
              {"key": "pap_noci", "title": "Posledních 14 nocí",
               "columns": ["Datum", "Užití h", "AHI", "Únik P95", "Tlak medián"],
               "rows": [[n["date"], "údaj chybí" if n["usage_h"] is None else n["usage_h"], n["ahi"],
                         n["leak_p95"], n["pressure_median"]]
                        for n in p.nights[-14:]]}][: 2 if p.nights else 1]
    warnings = p.warnings + [{"code": "identity_conflict", "severity": "medium", "text": x} for x in m.conflicts]
    status = "needs_review" if pid else "needs_patient"
    preview = {"id": f"imp-{datetime.now(UTC).strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(2)}", "kind": kind,
               "status": status, "patient_id": pid, "study_type": "pap", "recording_date": last,
               "match": {"method": "manual" if patient_id else m.method,
                         "confidence": 1.0 if patient_id else m.confidence, "candidates": m.candidates},
               "tables": tables,
               "values": {k: s[k] for k in ("pct_ge4h", "category", "avg_usage_h_used", "ahi_mean",
                                            "leak_p95_l_min", "pressure_median_cmh2o")},
               "pap_summary": s, "device": p.device, "period": {"from": first, "to": last}, "nights": p.nights,
               "warnings": warnings, "source": {"filename": filename, "extraction": "parser"}}
    store.save_import(preview["id"], kind, status, preview)
    return preview


def fhir_resources(p: dict, confirmed_by: str) -> list[dict]:
    pid = p["patient_id"]
    nights = []
    for n in p["nights"]:
        comps = [{"code": {"coding": [{"system": c.CS_SLEEP, "code": code, "display": disp}]},
                  "valueQuantity": {"value": n[k], "unit": unit, "system": c.UCUM, "code": unit}}
                 for k, code, disp, unit in COMPONENTS if n.get(k) is not None]
        if n.get("humidifier") is not None:
            hum = {"system": c.CS_SLEEP, "code": "pap-humidifier", "display": "Zvlhčovač"}
            comps.append({"code": {"coding": [hum]}, "valueBoolean": n["humidifier"]})
        nights.append({"resourceType": "Observation", "id": f"{pid}-papnight-{n['date'].replace('-', '')}",
                       "status": "final",
                       "category": [{"coding": [{"system": c.OBS_CAT, "code": "therapy"}]}],
                       "code": {"coding": [{"system": c.CS_SLEEP, "code": "pap-night", "display": "Noc PAP terapie"}],
                                "text": "Noc PAP terapie"},
                       "subject": {"reference": f"Patient/{pid}"}, "effectiveDateTime": n["date"], "component": comps}
                      | ({"note": [{"text": f"Zdroj: prismaTS, tlak medián {n['pressure_median_hpa']} hPa, "
                                            f"P90 {n['pressure_p90_hpa']} hPa; převedeno na cm H2O (× 1,01972)."}]}
                         if n.get("pressure_median_hpa") is not None or n.get("pressure_p90_hpa") is not None
                         else {}))
    s, last = p["pap_summary"], p["period"]["to"].replace("-", "")
    interp = {"good": "dobrá", "risk": "riziko", "poor": "nedostatečná"}[s["category"]]
    summ = {"resourceType": "Observation", "id": f"{pid}-papsum-{last}", "status": "final",
            "category": [{"coding": [{"system": c.OBS_CAT, "code": "therapy"}]}],
            "code": {"coding": [{"system": c.CS_SLEEP, "code": "pap-adherence-30d", "display": "Adherence k PAP"}],
                     "text": f"Adherence k PAP {p['period']['from'] or '…'} – {p['period']['to']}"},
            "subject": {"reference": f"Patient/{pid}"},
            # effectiveDateTime (ne effectivePeriod): patient_view řadí Observation podle effectiveDateTime
            "effectiveDateTime": p["period"]["to"],
            "valueQuantity": {"value": s["pct_ge4h"], "unit": "%", "system": c.UCUM, "code": "%"},
            "interpretation": [{"coding": [{"system": f"{c.BASE}/CodeSystem/adherence", "code": s["category"],
                                            "display": interp}]}]}
    res = [*nights, summ]
    prov = {"resourceType": "Provenance", "id": f"{pid}-papimp-{last}-prov",
            "target": [{"reference": f"Observation/{r['id']}"} for r in res],
            "recorded": datetime.now(UTC).isoformat(timespec="seconds"),
            "agent": [{"type": {"text": "import"}, "who": {"display": f"ClinicFlow import ({p['kind']})"}},
                      {"type": {"text": "verifier"}, "who": {"display": confirmed_by}}],
            "entity": [{"role": "source", "what": {"display": p["source"]["filename"]}}]}
    return [*res, prov]
