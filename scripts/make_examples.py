#!/usr/bin/env python3
"""Ukázkové odpovědi API (docs/04 §5) ze syntetické kohorty → shared/contracts/examples/*.json.

    python3 scripts/generate_synthetic.py --today 2026-11-27 && python3 scripts/make_examples.py   # v prostředí backendu
    python3 scripts/make_examples.py --today 2026-12-16 --out /tmp/x   # jiný den (např. offline ukázka webu)

Web je používá jako mock / offline režim, backend (C2) jako referenci tvaru. Tvary počítá přímo backend
(app/services/patient_view.py), takže příklady = odpovědi API nad IRIS. V příkladech je jen pseudonym.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pi/backend"))
from app.domain.sleep import SEVERITY_CS, check_sleep_architecture  # noqa: E402
from app.services.datastore import group, load_bundles  # noqa: E402
from app.services.patient_view import PatientView, comp  # noqa: E402

OUT = ROOT / "shared/contracts/examples"
TODAY = date(2026, 11, 27)  # „dnešek“ kontraktních příkladů (testy backendu běží ke stejnému dni)


def load() -> dict[str, dict[str, list[dict]]]:
    bundles = ROOT / "data/synthetic/bundles"
    if not any(bundles.glob("*.json")):
        raise SystemExit("Žádné bundly. Nejdřív: python3 scripts/generate_synthetic.py")
    return group(load_bundles(bundles))  # stejné seskupení jako backend nad FHIR


def table(key: str, title: str, columns: list[str], rows: list[list]) -> dict:
    return {"key": key, "title": title, "columns": columns, "rows": rows}


def mono(tables: list[dict]) -> str:
    out = []
    for t in tables:
        cells = [t["columns"]] + [["" if v is None else str(v).replace(".", ",") if isinstance(v, float) else str(v)
                                   for v in r] for r in t["rows"]]
        widths = [max(len(r[i]) for r in cells) for i in range(len(t["columns"]))]
        out.append(t["title"])
        out += ["  ".join(c.ljust(w) if i == 0 else c.rjust(w) for i, (c, w) in enumerate(zip(r, widths)))
                for r in cells]
        out.append("")
    return "\n".join(out)


def s001_imports() -> tuple[dict, dict]:
    src = json.loads((ROOT / "data/extrahovano/S001_diagnostika_a_titrace.json").read_text(encoding="utf-8"))
    dg, tit = src["vysetreni_1_diagnostika"], src["vysetreni_2_titrace"]
    resp = table("respiracni_udalosti", "Přehled respiračních událostí",
                 ["Událost", "Celkem /h", "Na zádech", "Na boku", "Počet"],
                 [[r["udalost"], r["index_celkem_h"], None, None, r["pocet"]] for r in dg["respiracni_udalosti"]["radky"]])
    s = dg["spo2_tf"]
    spo2 = table("spo2", "Saturace a tepová frekvence", ["Parametr", "Hodnota"],
                 [["ODI /h", s["odi_h"]], ["SpO2 průměr %", s["spo2_prumer_pct"]], ["SpO2 min %", s["spo2_min_pct"]],
                  ["SpO2 < 90 % (% času)", s["spo2_pod_90_pct"]], ["SpO2 < 90 % (min)", s["spo2_pod_90_min"]],
                  ["TF průměr /min", s["tf_prumer"]]])
    pg = {"id": "imp-20261127-0001", "kind": "nox", "status": "needs_review", "patient_id": "S001",
          "match": {"method": "rc", "confidence": 1.0}, "tables": [resp, spo2],
          "values": {"ahi": dg["prehled"]["ahi"], "odi": dg["prehled"]["odi"], "t90_pct": s["spo2_pod_90_pct"],
                     "si_pct": dg["prehled"]["si_pct"], "spo2_mean_pct": s["spo2_prumer_pct"],
                     "spo2_min_pct": s["spo2_min_pct"]},
          "warnings": [], "source": {"filename": "S001_PG_20261030_Noxturnal.pdf", "extraction": "parser"}}
    a = tit["architektura_spanku"]
    stages = {st["stadium"]: st["min"] for st in a["stadia"]}
    check = check_sleep_architecture(stages, 353)
    arch = table("architektura_spanku", "Architektura spánku", ["Stadium", "min", "% TST"],
                 [[st["stadium"], st["min"], st["tst_pct"]] for st in a["stadia"]])
    psg = {"id": "imp-20261127-0002", "kind": "nox", "status": "needs_review", "patient_id": "S001",
           "match": {"method": "name_dob", "confidence": 0.9}, "tables": [arch],
           "values": {"ahi": tit["respiracni_na_terapii"]["ahi"], "odi": tit["respiracni_na_terapii"]["odi"],
                      "tst_min": 353, "trt_min": a["trt_min"], "sleep_efficiency_pct": a["efektivita_pct"],
                      "sleep_latency_min": a["spankova_latence_min"], "rem_latency_min": a["rem_latence_min"]},
           "warnings": [{"code": "tst_mismatch", "text": w, "severity": "medium"} for w in check.warnings],
           "source": {"filename": "S001_PSG_titrace_20261110_Noxturnal.pdf", "extraction": "parser"}}
    sections = [{"key": "anamneza", "title": "Subjektivně", "text": src["anamneza_subj"], "ai": False, "edited": False},
                {"key": "vysetreni", "title": "Vyšetření",
                 "text": f"{dg['typ']}, přístroj {dg['pristroj']}, doba analýzy {dg['doba_analyzy']}, "
                         f"kvalita záznamu {dg['kvalita_zaznamu_pct']} %.", "ai": False, "edited": False},
                {"key": "zaver", "title": "Závěr", "text": dg["zaver"], "ai": False, "edited": False},
                {"key": "doporuceni", "title": "Doporučení", "text": dg["doporuceni"], "ai": True, "edited": False}]
    tables = [resp, spo2]
    text = "Zpráva z polygrafického vyšetření\nS001 · žena · 72 let\n\n" + "\n\n".join(
        f"{s['title']}:\n{s['text']}" for s in sections[:2]) + "\n\n" + mono(tables) + "\n".join(
        f"{s['title']}:\n{s['text']}\n" for s in sections[2:])
    report = {"id": "S001-rep-20261127-01", "patient_id": "S001", "template": "pg", "status": "draft",
              "title": "Zpráva z polygrafického vyšetření", "sections": sections, "tables": tables, "text_mono": text,
              "warnings": [], "provenance": {"sources": ["DiagnosticReport/S001-pg-20261030"], "ai_model": "mock"}}
    return {"pg": pg, "psg": psg}, report


def main() -> int:
    global TODAY, OUT
    ap = argparse.ArgumentParser()
    ap.add_argument("--today", type=date.fromisoformat, default=TODAY)
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()
    TODAY, OUT = args.today, args.out.resolve()
    pts = {pid: PatientView(res, TODAY) for pid, res in load().items()}
    rows = [p.row() for p in pts.values()]
    alerts = sorted((a for p in pts.values() for a in p.alerts()),
                    key=lambda a: ({"high": 0, "medium": 1, "low": 2}[a["severity"]], a["patient_id"]))
    imports, report = s001_imports()
    q = json.loads((ROOT / "shared/fhir/Questionnaire-ess-cz.json").read_text(encoding="utf-8"))
    s011 = pts["S011"]
    s011_sum = s011.pap_summary(30)
    s7 = s011.pap_summary(7)
    last = s011.nights[-1]
    sev = defaultdict(int)
    adh = defaultdict(int)
    for r in rows:
        sev[r["severity"]] += 1
        adh[r["adherence_category"]] += 1
    deltas = [r["ess_delta"] for r in rows if r["ess_delta"] is not None]
    files = {
        "patients.json": rows,
        "patient-S001.json": pts["S001"].detail(),
        "patient-S002.json": pts["S002"].detail(),
        "patient-S011.json": pts["S011"].detail(),
        "timeline-S001.json": pts["S001"].timeline(),
        "timeline-S011.json": s011.timeline(),
        "observations-S001.json": pts["S001"].observations(),
        "pap-nightly-S002.json": pts["S002"].nightly(90),
        "pap-nightly-S011.json": s011.nightly(90),
        "pap-summary-S002.json": pts["S002"].pap_summary(30),
        "pap-summary-S011.json": s011_sum,
        "alerts.json": alerts,
        "import-preview-nox-pg-S001.json": imports["pg"],
        "import-preview-nox-psg-S001.json": imports["psg"],
        "report-S001-pg.json": report,
        "kiosk-session.json": {"patient_display": pts["S001"].display, "questionnaire": q,
                               "expires_at": "2026-11-27T08:15:00Z"},
        "kiosk-submit-response.json": {"ess_total": 8, "interpretation": {"code": "normal-high",
                                                                          "label": "Vyšší normální denní spavost"},
                                       "bmi": 28.8, "stored": "fhir",
                                       "fhir_ids": ["QuestionnaireResponse/S001-ess-20261127071512000",
                                                    "Observation/S001-esstotal-20261127071512000"]},
        "patient-app-summary-S011.json": {
            "patient_display": s011.display,
            "last_night": {"date": last["effectiveDateTime"][:10], "usage_h": comp(last, "pap-usage"),
                           "ok": (comp(last, "pap-usage") or 0) >= 4},
            "adherence_7d": s7["pct_ge4h"], "adherence_30d": s011_sum["pct_ge4h"], "next_visit": s011.next_visit(),
            "notifications": [{"id": c["id"], "created_at": c["sent"], "kind": "non_use",
                               "title": "Přístroj jste nepoužíval(a)", "text": c["payload"][0]["contentString"],
                               "read": False} for c in s011.r.get("Communication", [])]},
        "analytics-overview.json": {
            "patients": len(rows), "on_pap": sum(r["on_pap"] for r in rows),
            "severity": {k: sev[k] for k in ("mild", "moderate", "severe")},
            "adherence": {k: adh[k] for k in ("good", "risk", "poor")},
            "ess_mean_change": round(sum(deltas) / len(deltas), 1) if deltas else None,
            "open_alerts": len(alerts), "minutes_saved_estimate": 20 * len(rows)},
    }
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (OUT / name).write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    by_code = defaultdict(int)
    for a in alerts:
        by_code[a["code"]] += 1
    print(f"Zapsáno {len(files)} příkladů do {OUT}; varování: {dict(by_code)}")
    print("Tíže:", dict(sev), "· adherence:", dict(adh), "· S001 severity", SEVERITY_CS.get(rows[0]["severity"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
