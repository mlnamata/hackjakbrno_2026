#!/usr/bin/env python3
"""Ukázkové odpovědi API (docs/04 §5) ze syntetické kohorty → shared/contracts/examples/*.json.

    python3 scripts/generate_synthetic.py && python3 scripts/make_examples.py

Web je používá jako mock / offline režim, backend (C2) jako referenci tvaru. Čísla počítá doménová logika
backendu (pi/backend/app/domain), takže sedí s tím, co uvidí lékař nad IRIS. V příkladech je jen pseudonym.
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pi/backend"))
from app.domain.sleep import (SEVERITY_CS, adherence, ahi_severity, check_sleep_architecture,  # noqa: E402
                              component_entitlements, vzp_signal_code)

OUT = ROOT / "shared/contracts/examples"
TODAY = date(2026, 11, 27)  # = generate_synthetic.TODAY
NOW = f"{TODAY.isoformat()}T07:00:00Z"
SEX_CS = {"female": "žena", "male": "muž"}


def load() -> dict[str, dict[str, list[dict]]]:
    files = sorted((ROOT / "data/synthetic/bundles").glob("*.json"))
    if not files:
        raise SystemExit("Žádné bundly. Nejdřív: python3 scripts/generate_synthetic.py")
    out: dict[str, dict[str, list[dict]]] = {}
    for f in files:
        by_type: dict[str, list[dict]] = defaultdict(list)
        for e in json.loads(f.read_text(encoding="utf-8"))["entry"]:
            by_type[e["resource"]["resourceType"]].append(e["resource"])
        out[f.stem] = by_type
    return out


def code_of(r: dict) -> str:
    return r["code"]["coding"][0]["code"]


def comp(o: dict, code: str):
    for c in o.get("component", []):
        if c["code"]["coding"][0]["code"] == code:
            return c.get("valueQuantity", {}).get("value", c.get("valueBoolean"))
    return None


def age(p: dict) -> int:
    b = date.fromisoformat(p["birthDate"])
    return TODAY.year - b.year - ((TODAY.month, TODAY.day) < (b.month, b.day))


def display(p: dict) -> str:
    return f"{p['id']} · {SEX_CS[p['gender']]} · {age(p)} let"


class Pt:
    """Pohled na jednoho pacienta nad jeho FHIR resources (stejná data jako v IRIS)."""

    def __init__(self, res: dict[str, list[dict]]):
        self.r = res
        self.p = res["Patient"][0]
        self.id = self.p["id"]
        obs = res.get("Observation", [])
        self.nights = sorted((o for o in obs if code_of(o) == "pap-night"), key=lambda o: o["effectiveDateTime"])
        self.night_by_day = {o["effectiveDateTime"][:10]: o for o in self.nights}
        self.ess = sorted((o for o in obs if code_of(o) == "ess-total"), key=lambda o: o["effectiveDateTime"])
        self.reports = sorted(res.get("DiagnosticReport", []), key=lambda r: r["effectiveDateTime"])
        self.obs_by_id = {o["id"]: o for o in obs}
        dus = res.get("DeviceUseStatement", [])
        self.issued = date.fromisoformat(dus[0]["timingPeriod"]["start"]) if dus else None

    def report_value(self, kind: str, metric: str) -> float | None:
        for rep in reversed(self.reports):
            if code_of(rep) == kind and f"{rep['id']}-{metric}" in self.obs_by_id:
                return self.obs_by_id[f"{rep['id']}-{metric}"]["valueQuantity"]["value"]
        return None

    def window(self, days: int) -> list[date]:
        start = TODAY - timedelta(days=days)
        if self.issued and self.issued > start:
            start = self.issued
        return [start + timedelta(days=i) for i in range((TODAY - start).days)]

    def usage(self, d: date) -> float | None:
        o = self.night_by_day.get(d.isoformat())
        return comp(o, "pap-usage") if o else None

    def pap_summary(self, days: int = 30) -> dict | None:
        win = self.window(days)
        if not self.issued or not win:
            return None
        a = adherence([self.usage(d) for d in win])
        used = [self.night_by_day[d.isoformat()] for d in win
                if d.isoformat() in self.night_by_day and comp(self.night_by_day[d.isoformat()], "pap-usage")]

        def mean(code: str) -> float | None:
            vals = [comp(o, code) for o in used]
            return round(sum(vals) / len(vals), 1) if vals else None

        code, text = self.vzp(a.compliant)
        return {"days": days, "nights_total": a.nights_total, "nights_used": a.nights_used,
                "nights_ge4h": a.nights_ge4h, "pct_ge4h": a.pct_ge4h, "category": a.category,
                "avg_usage_h_all": a.avg_usage_h_all, "avg_usage_h_used": a.avg_usage_h_used,
                "ahi_mean": mean("pap-ahi"), "leak_p95_l_min": mean("pap-leak-p95"),
                "pressure_median_cmh2o": mean("pap-pressure-median"), "vzp_code": {"code": code, "text": text}}

    def vzp(self, good: bool) -> tuple[str, str]:
        controls = [e for e in self.r.get("Encounter", []) if "kontrola" in e["type"][0]["text"]]
        last = max((date.fromisoformat(e["period"]["start"][:10]) for e in controls), default=None)
        # ponytail: "chodí na kontroly" = kontrola za posledních 13 měsíců nebo terapie mladší 13 měsíců
        attends = (last and (TODAY - last).days <= 400) or (self.issued and (TODAY - self.issued).days <= 400)
        return vzp_signal_code(bool(attends), good)

    def next_visit(self) -> str | None:
        future = sorted(a["start"] for a in self.r.get("Appointment", []) if a["start"][:10] >= TODAY.isoformat())
        return future[0][:10] if future else None

    def alerts(self) -> list[dict]:
        """ponytail: zjednodušená pravidla docs/05 §4.4 jen pro ukázková data; skutečná jsou v app/domain/alerts.py (#27)."""
        out = []
        day = TODAY.strftime("%Y%m%d")

        def add(code, severity, text, evidence):
            out.append({"id": f"{self.id}-alert-{code.replace('_', '-')}-{day}", "patient_id": self.id,
                        "patient_display": display(self.p), "code": code, "severity": severity, "text": text,
                        "evidence": evidence, "created_at": NOW, "status": "open"})

        if self.issued:
            new = (TODAY - self.issued).days <= 30
            n = 2 if new else 3
            last = [TODAY - timedelta(days=i) for i in range(n, 0, -1)]
            usage = [self.usage(d) for d in last]
            if all((u or 0) < 4 for u in usage):
                add("non_use", "high", f"{n} noci po sobě < 4 h" + (" (prvních 30 dní terapie)" if new else ""),
                    {"nights": {d.isoformat(): u for d, u in zip(last, usage)}})
            s = self.pap_summary(30)
            if s and s["pct_ge4h"] < 70:
                add("low_adherence", "high" if s["pct_ge4h"] < 50 else "medium",
                    f"Adherence {s['pct_ge4h']} % nocí ≥ 4 h za 30 dní", {"pct_ge4h": s["pct_ge4h"]})
            last3 = [self.night_by_day.get((TODAY - timedelta(days=i)).isoformat()) for i in (3, 2, 1)]
            if all(o and (comp(o, "pap-ahi") or 0) > 10 for o in last3):
                add("residual_ahi", "high", "Reziduální AHI > 10/h 3 noci po sobě (k posouzení)",
                    {"ahi": [comp(o, "pap-ahi") for o in last3]})
            if all(o and (comp(o, "pap-leak-p95") or 0) > 24 for o in last3):
                add("high_leak", "medium", "Únik P95 > 24 l/min 3 noci po sobě",
                    {"leak_p95_l_min": [comp(o, "pap-leak-p95") for o in last3]})
            last_data = self.nights[-1]["effectiveDateTime"][:10] if self.nights else None
            if not last_data or (TODAY - date.fromisoformat(last_data)).days > 7:
                add("missing_data", "medium", f"Bez dat z cloudu od {last_data}", {"last_data": last_data})
            ent = component_entitlements(self.issued, {}, TODAY)
            due = [k for k, v in ent.items() if v["entitled_now"]]
            if due:
                add("entitlement_due", "low", "Nárok na komponenty: " + ", ".join(due), {"components": ent})
        if len(self.ess) >= 2:
            a, b = self.ess[-2]["valueInteger"], self.ess[-1]["valueInteger"]
            if b - a >= 3:
                add("ess_worse", "medium", f"ESS {a} → {b} (+{b - a} b.)", {"previous": a, "last": b})
        nv = self.next_visit()
        if nv and (date.fromisoformat(nv) - TODAY).days <= 14:
            add("visit_due", "low", f"Kontrola {nv}", {"appointment": nv})
        return out

    def row(self) -> dict:
        dg = next((c for c in self.r.get("Condition", []) if c["code"]["coding"][0]["code"] == "G47.3"), None)
        ahi_diag = self.report_value("pg", "ahi")
        s = self.pap_summary(30)
        ess = [o["valueInteger"] for o in self.ess]
        return {"id": self.id, "display": display(self.p), "sex": self.p["gender"], "age": age(self.p),
                "dg": {"code": "G47.3", "text": dg["code"]["text"]} if dg else None,
                "severity": ahi_severity(ahi_diag), "ahi_diag": ahi_diag,
                "ahi_residual": s["ahi_mean"] if s else self.report_value("psg", "ahi"),
                "ess_last": ess[-1] if ess else None, "ess_delta": ess[-1] - ess[-2] if len(ess) > 1 else None,
                "on_pap": self.issued is not None, "adherence_30d_pct": s["pct_ge4h"] if s else None,
                "adherence_category": s["category"] if s else None,
                "alerts": [{"code": a["code"], "severity": a["severity"], "text": a["text"]} for a in self.alerts()],
                "next_visit": self.next_visit()}

    def detail(self) -> dict:
        d = self.row()
        d["conditions"] = [{"code": c["code"]["coding"][0]["code"], "text": c["code"]["text"],
                            "onset": c.get("onsetDateTime"), "note": (c.get("note") or [{}])[0].get("text")}
                           for c in self.r.get("Condition", [])]
        d["medications"] = [{"text": m["medicationCodeableConcept"]["text"],
                             "atc": (m["medicationCodeableConcept"].get("coding") or [{}])[0].get("code"),
                             "dosage": m["dosage"][0]["text"]} for m in self.r.get("MedicationStatement", [])]
        dev = (self.r.get("Device") or [None])[0]
        d["device"] = None if not dev else {
            "manufacturer": dev["manufacturer"], "model": dev["deviceName"][0]["name"],
            "serial": dev.get("serialNumber"),
            "mode": dev["property"][0]["valueCode"][0]["text"],
            "settings": {p["type"]["text"]: f"{p['valueQuantity'][0]['value']} cm H2O"
                         for p in dev["property"] if "valueQuantity" in p},
            "issued": self.issued.isoformat()}
        anthro = {}
        for o in sorted(self.r.get("Observation", []), key=lambda o: o["effectiveDateTime"]):
            key = {"8302-2": "height_cm", "29463-7": "weight_kg", "39156-5": "bmi", "neck-circ": "neck_cm"}.get(
                code_of(o))
            if key:
                anthro[key] = o["valueQuantity"]["value"]
                anthro["date"] = o["effectiveDateTime"][:10]
        d["anthropometry"] = anthro or None
        d["entitlements"] = component_entitlements(self.issued, {}, TODAY) if self.issued else None
        s = self.pap_summary(30)
        d["vzp_code"] = s["vzp_code"] if s else None
        return d

    def timeline(self) -> list[dict]:
        ev = []
        for qr in self.r.get("QuestionnaireResponse", []):
            total = next(i["answer"][0]["valueInteger"] for i in qr["item"] if i["linkId"] == "ess-total")
            ev.append((qr["authored"], "questionnaire", "Dotazník ESS", f"ESS {total} b.",
                       f"QuestionnaireResponse/{qr['id']}"))
        for rep in self.reports:
            kind = code_of(rep)
            ev.append((rep["effectiveDateTime"], "diagnostics" if kind == "pg" else "titration", rep["code"]["text"],
                       rep["conclusion"], f"DiagnosticReport/{rep['id']}"))
        for dev in self.r.get("Device", []):
            ev.append((self.issued.isoformat(), "device", "Výdej PAP přístroje",
                       f"{dev['manufacturer']} {dev['deviceName'][0]['name']}", f"Device/{dev['id']}"))
        for e in self.r.get("Encounter", []):
            ev.append((e["period"]["start"], "visit", e["type"][0]["text"].capitalize(), "Proběhlá návštěva",
                       f"Encounter/{e['id']}"))
        for a in self.r.get("Appointment", []):
            ev.append((a["start"], "visit", a["description"], "Plánovaná kontrola", f"Appointment/{a['id']}"))
        for al in self.alerts():
            ev.append((al["created_at"], "alert", f"Varování: {al['code']}", al["text"], f"Flag/{al['id']}"))
        ev.sort(key=lambda e: e[0], reverse=True)
        return [{"date": d[:10], "kind": k, "title": t, "summary": s, "fhir_ref": f} for d, k, t, s, f in ev]

    def observations(self) -> dict:
        out: dict[str, list] = {"ess-total": [], "ahi": [], "bmi": []}
        for o in self.ess:
            out["ess-total"].append({"date": o["effectiveDateTime"][:10], "value": o["valueInteger"],
                                     "unit": "{score}", "source": "ESS dotazník"})
        for rep in self.reports:
            o = self.obs_by_id.get(f"{rep['id']}-ahi")
            if o:
                out["ahi"].append({"date": rep["effectiveDateTime"][:10], "value": o["valueQuantity"]["value"],
                                   "unit": "/h", "source": code_of(rep).upper()})
        for n in self.nights[-90:]:
            if comp(n, "pap-usage"):
                out["ahi"].append({"date": n["effectiveDateTime"][:10], "value": comp(n, "pap-ahi"), "unit": "/h",
                                   "source": "PAP"})
        for o in self.r.get("Observation", []):
            if code_of(o) == "39156-5":
                out["bmi"].append({"date": o["effectiveDateTime"][:10], "value": o["valueQuantity"]["value"],
                                   "unit": "kg/m2", "source": "antropometrie"})
        return out

    def nightly(self, days: int = 90) -> list[dict]:
        since = (TODAY - timedelta(days=days)).isoformat()
        return [{"date": n["effectiveDateTime"][:10], "usage_h": comp(n, "pap-usage"), "ahi": comp(n, "pap-ahi"),
                 "leak_p95_l_min": comp(n, "pap-leak-p95"), "pressure_median_cmh2o": comp(n, "pap-pressure-median"),
                 "humidifier": comp(n, "pap-humidifier")} for n in self.nights if n["effectiveDateTime"] >= since]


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
    pts = {pid: Pt(res) for pid, res in load().items()}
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
        "kiosk-session.json": {"patient_display": display(pts["S001"].p), "questionnaire": q,
                               "expires_at": "2026-11-27T08:15:00Z"},
        "kiosk-submit-response.json": {"ess_total": 8, "interpretation": {"code": "normal-high",
                                                                          "label": "Vyšší normální denní spavost"},
                                       "bmi": 28.8, "stored": "fhir",
                                       "fhir_ids": ["QuestionnaireResponse/S001-ess-20261127071512000",
                                                    "Observation/S001-esstotal-20261127071512000"]},
        "patient-app-summary-S011.json": {
            "patient_display": display(s011.p),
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
    print(f"Zapsáno {len(files)} příkladů do {OUT.relative_to(ROOT)}; varování: {dict(by_code)}")
    print("Tíže:", dict(sev), "· adherence:", dict(adh), "· S001 severity", SEVERITY_CS.get(rows[0]["severity"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
