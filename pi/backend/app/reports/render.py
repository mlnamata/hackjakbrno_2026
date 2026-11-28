"""Klinické zprávy ze šablon: „stejná šablona, jiná data“ (konzultace FN Brno). docs/04 §5.6.

Šablona = funkce, která z dat pacienta (PatientView nad FHIR) sestaví sekce a kompletní tabulky. Text pro AMIS
(`text_mono`) má tabulky zarovnané mezerami jako zprávy v AMIS, takže se vloží 1:1. Doporučení se skládá
deterministicky z pravidel (žádné LLM); AI návrh je samostatný krok s `ai: true`.
"""

from __future__ import annotations

import re
from datetime import UTC, date, datetime, timedelta

from app import store
from app.domain.sleep import SEVERITY_CS, ahi_severity
from app.services.patient_view import PatientView, code_of

TEMPLATES = {
    "pg": "Zpráva z polygrafického vyšetření",
    "psg-titrace": "Zpráva z polysomnografie – titrace přetlakové léčby",
    "ambulantni-kontrola-pap": "Zpráva o ambulantním vyšetření – kontrola PAP terapie",
    "zadost-pap": "Příloha k žádosti o CPAP/BiPAP (pojišťovna)",
}
METRIC_ROWS = [
    ("ahi", "AHI", "/h"),
    ("oa-index", "Obstrukční apnoe index", "/h"),
    ("ca-index", "Centrální apnoe index", "/h"),
    ("hypopnea-index", "Hypopnoe index", "/h"),
    ("odi", "ODI", "/h"),
    ("t90", "SpO2 < 90 % (% času)", "%"),
    ("spo2-mean", "SpO2 průměr", "%"),
    ("spo2-min", "SpO2 minimum", "%"),
    ("si", "Snore index", "%"),
    ("tst", "TST", "min"),
    ("sleep-efficiency", "Efektivita spánku", "%"),
]


COMPONENT_CS = {"maska": "maska", "filtry": "filtry", "hadice": "hadice", "zvlhcovac": "zvlhčovač"}


def cz_date(iso: str) -> str:
    d = date.fromisoformat(iso[:10])
    return f"{d.day}. {d.month}. {d.year}"


def fmt(v) -> str:
    if v is None:
        return ""
    if isinstance(v, float):
        return f"{v:.1f}".replace(".", ",")
    return str(v)


def mono_table(t: dict) -> str:
    cells = [t["columns"]] + [[fmt(v) for v in r] for r in t["rows"]]
    widths = [max(len(r[i]) for r in cells) for i in range(len(t["columns"]))]
    lines = [t["title"]]
    lines += [
        "  ".join(c.ljust(w) if i == 0 else c.rjust(w) for i, (c, w) in enumerate(zip(r, widths, strict=False)))
        for r in cells
    ]
    return "\n".join(lines)


def _report(v: PatientView, kind: str) -> dict | None:
    reps = [r for r in v.reports if code_of(r) == kind]
    return reps[-1] if reps else None


def _rows_table(v: PatientView, rid: str, key: str, title: str) -> dict | None:
    """Tabulka z importu (Observation `{rid}-{key}-{n}` s komponentami) – kompletní, ne jen text."""
    pat = re.compile(rf"^{re.escape(rid)}-{re.escape(key)}-(\d+)$")
    obs = sorted((o for o in v.r.get("Observation", []) if pat.match(o["id"])),
                 key=lambda o: int(pat.match(o["id"]).group(1)))
    if not obs:
        return None
    cols = []
    for o in obs:
        for comp in o.get("component", []):
            if comp["code"]["text"] not in cols:
                cols.append(comp["code"]["text"])
    rows = []
    for o in obs:
        vals = {comp["code"]["text"]: comp.get("valueString") for comp in o.get("component", [])}
        rows.append([o["code"]["text"].split(": ", 1)[-1]] + [vals.get(c) for c in cols])
    return {"key": key, "title": title, "columns": ["Položka", *cols], "rows": rows}


def _metric_table(v: PatientView, rid: str, title: str) -> dict:
    rows = []
    for code, label, unit in METRIC_ROWS:
        o = v.obs_by_id.get(f"{rid}-{code}")
        if o and "valueQuantity" in o:
            rows.append([label, o["valueQuantity"]["value"], unit])
    return {"key": "hodnoty", "title": title, "columns": ["Parametr", "Hodnota", "Jednotka"], "rows": rows}


def _sec(key: str, title: str, text: str, ai: bool = False) -> dict:
    return {"key": key, "title": title, "text": text, "ai": ai, "edited": False}


def has_orl(v: PatientView) -> bool:
    """ORL vyšetření s indikací léčby PAP: dokument nebo zpráva, jejíž název či typ obsahuje „ORL“."""
    for key in ("DocumentReference", "DiagnosticReport"):
        for r in v.r.get(key, []):
            txt = " ".join(str(x) for x in (r.get("description"), (r.get("type") or {}).get("text"),
                                            (r.get("code") or {}).get("text")) if x)
            if "orl" in txt.lower():
                return True
    return False


def completeness(v: PatientView) -> list[dict]:
    """Povinné podklady přílohy k žádosti o PAP (formulář FN Brno). Každá položka: code, label, present, detail."""
    d = v.detail()
    anthro = d.get("anthropometry") or {}
    dev = d.get("device") or {}
    psg = _report(v, "psg")
    items = [
        ("diagnostika", "Diagnostické vyšetření (PG/PSG) s AHI", v.report_value("pg", "ahi") is not None
         or v.report_value("psg", "ahi") is not None),
        ("ess", "Dotazník spavosti ESS", d.get("ess_last") is not None),
        ("bmi", "Výška a váha (BMI)", bool(anthro.get("bmi"))),
        ("titrace", "Výsledek titrace (PSG) s nastavením přístroje", bool(psg and psg.get("conclusion")) and bool(dev)),
        ("orl", "ORL vyšetření s indikací léčby PAP", has_orl(v)),
        ("komorbidity", "Komorbidity", bool(d.get("conditions"))),
    ]
    return [{"code": c, "label": lbl, "present": ok} for c, lbl, ok in items]


def _build_zadost(v: PatientView) -> tuple[list[dict], list[dict], list[str], list[dict]]:
    """Příloha k žádosti o CPAP/BiPAP: tíže OSA, hodnoty, ESS, BMI, titrace, komorbidity, kontrola úplnosti."""
    d = v.detail()
    kind = "pg" if _report(v, "pg") else "psg"
    rep = _report(v, kind)
    if not rep:
        raise ValueError(f"Pacient {v.id} nemá diagnostické vyšetření (PG/PSG).")
    rid = rep["id"]
    ahi = v.report_value("pg", "ahi") or v.report_value("psg", "ahi")
    sev = ahi_severity(ahi)
    sources = [f"DiagnosticReport/{rid}"]
    secs = [
        _sec("diagnoza", "Diagnóza a tíže OSA",
             f"{(d.get('dg') or {}).get('text') or 'údaj chybí'}. "
             f"Vyšetření ze dne {cz_date(rep['effectiveDateTime'])}. "
             f"AHI {fmt(ahi) or 'údaj chybí'}/h, ODI {fmt(v.report_value(kind, 'odi')) or 'údaj chybí'}/h, "
             f"T90 {fmt(v.report_value(kind, 't90')) or 'údaj chybí'} %. Tíže OSA podle AHI: "
             f"{SEVERITY_CS.get(sev, 'neurčeno')}."),
    ]
    anthro = d.get("anthropometry") or {}
    secs.append(_sec("spavost", "Spavost a antropometrie",
                     (f"ESS {d['ess_last']} b. " if d.get("ess_last") is not None else "ESS: údaj chybí. ")
                     + (f"BMI {fmt(anthro.get('bmi'))} kg/m², obvod krku {fmt(anthro.get('neck_cm'))} cm."
                        if anthro.get("bmi") else "BMI: údaj chybí.")))
    psg = _report(v, "psg")
    dev = d.get("device")
    if psg:
        sources.append(f"DiagnosticReport/{psg['id']}")
    secs.append(_sec("titrace", "Titrace a nastavení přístroje",
                     (f"Titrace ze dne {cz_date(psg['effectiveDateTime'])}: "
                      f"{(psg.get('conclusion') or 'závěr chybí').rstrip('.')}. "
                      if psg else "Titrace (PSG): údaj chybí. ")
                     + (f"Přístroj {dev.get('manufacturer', '')} {dev['model']}, režim {dev.get('mode', '')}"
                        + (f", {', '.join(f'{k} {x}' for k, x in (dev.get('settings') or {}).items())}.")
                        if dev else "Přístroj zatím nebyl vydán.")))
    conds = d.get("conditions") or []
    secs.append(_sec("komorbidity", "Komorbidity",
                     "; ".join(f"{c['code']} {c['text']}" + (f" ({c['note']})" if c.get("note") else "") for c in conds)
                     or "údaj chybí"))
    checks = completeness(v)
    missing = [c for c in checks if not c["present"]]
    secs.append(_sec("uplnost", "Kontrola úplnosti přílohy",
                     "\n".join(f"{'ano' if c['present'] else 'CHYBÍ'}: {c['label']}" for c in checks)))
    warns = [{"code": f"missing_{c['code']}", "severity": "medium", "blocking": True,
              "text": f"Chybí: {c['label']}. Bez něj pojišťovna žádost nemusí uznat."} for c in missing]
    return secs, [_metric_table(v, rid, "Souhrn hodnot z vyšetření")], sources, warns


def build(v: PatientView, template: str) -> dict:
    if template not in TEMPLATES:
        raise ValueError(f"Neznámá šablona: {template}")
    sections: list[dict] = []
    tables: list[dict] = []
    sources: list[str] = []
    warnings: list[dict] = []
    if template == "zadost-pap":
        sections, tables, sources, warnings = _build_zadost(v)
    elif template in ("pg", "psg-titrace"):
        kind = "pg" if template == "pg" else "psg"
        rep = _report(v, kind)
        if not rep:
            raise ValueError(f"Pacient {v.id} nemá vyšetření {kind.upper()}.")
        rid = rep["id"]
        sources.append(f"DiagnosticReport/{rid}")
        day = rep["effectiveDateTime"][:10]
        sections.append(_sec("vysetreni", "Vyšetření", f"{rep['code'].get('text')} ze dne {cz_date(day)}."))
        imported = [
            _rows_table(v, rid, "respiracni-udalosti", "Přehled respiračních událostí"),
            _rows_table(v, rid, "spo2", "Saturace a tepová frekvence"),
            _rows_table(v, rid, "architektura-spanku", "Architektura spánku"),
            _rows_table(v, rid, "respirace-na-terapii", "Respirační události na terapii"),
        ]
        tables += [t for t in imported if t]
        tables.append(_metric_table(v, rid, "Souhrn hodnot"))
        if kind == "psg":
            from app.domain.psg_protocol import summarize
            day = rep["effectiveDateTime"][:10]
            prots = [r for r in store.list_psg_protocols(v.id) if abs((date.fromisoformat(r["measured_on"])
                                                                        - date.fromisoformat(day)).days) <= 1]
            if prots:  # protokol technika z téže noci
                sm = summarize(prots[0]["payload"])
                sections.append(_sec("protokol", "Protokol spánkového technika", sm["text"]))
                if sm["table"]:
                    tables.append(sm["table"])
                sources.append(f"QuestionnaireResponse/{prots[0]['id']}")
        sections.append(_sec("zaver", "Závěr", rep.get("conclusion") or "údaj chybí"))
        ahi = v.report_value(kind, "ahi")
        if kind == "pg":
            sev = ahi_severity(ahi)
            rec = {
                "severe": "Vzhledem k tíži OSA indikována léčba pozitivním tlakem v dýchacích cestách (PAP). "
                "K nastavení terapie (titrace) pozvat do spánkového centra.",
                "moderate": "Indikována léčba pozitivním tlakem v dýchacích cestách (PAP), "
                "titrace ve spánkovém centru.",
                "mild": "Lehká OSA: režimová opatření, zvážit poziční terapii nebo ORL vyšetření; PAP podle "
                "symptomů (ESS).",
                "none": "Bez známek OSA dle AHI; dle klinického obrazu zvážit jinou příčinu potíží.",
            }.get(sev or "", "")
            sections.append(
                _sec(
                    "doporuceni",
                    "Doporučení",
                    (f"Tíže OSA: {SEVERITY_CS.get(sev, 'neurčeno')} (AHI {fmt(ahi)}/h). " if ahi else "")
                    + rec
                    + " Režimová opatření (hygiena spánku, redukce hmotnosti, nespat na zádech).",
                )
            )
        else:
            dev = v.detail().get("device")
            sections.append(
                _sec(
                    "doporuceni",
                    "Doporučení",
                    f"Reziduální AHI na terapii {fmt(ahi)}/h. "
                    + (
                        f"Nastavení: {dev['mode']} {', '.join(f'{k} {x}' for k, x in dev['settings'].items())}. "
                        if dev
                        else ""
                    )
                    + "Léčba pozitivním tlakem je trvalá, min. 4 h denně. Kontrola do 1–3 měsíců.",
                )
            )
    else:
        s = v.pap_summary(30)
        d = v.detail()
        if not s:
            raise ValueError(f"Pacient {v.id} nemá PAP terapii.")
        dev = d.get("device") or {}
        tables.append(
            {
                "key": "pap",
                "title": "Data z přístroje (posledních 30 nocí)",
                "columns": ["Parametr", "Hodnota"],
                "rows": [
                    ["Noci s užitím ≥ 4 h (%)", s["pct_ge4h"]],
                    ["Průměrné užití – všechny noci (h)", s["avg_usage_h_all"]],
                    ["Průměrné užití – použité noci (h)", s["avg_usage_h_used"]],
                    ["Reziduální AHI (/h)", s["ahi_mean"]],
                    ["Únik P95 (l/min)", s["leak_p95_l_min"]],
                    ["Tlak medián (cm H2O)", s["pressure_median_cmh2o"]],
                ],
            }
        )
        compliance = {"good": "compliance plná", "risk": "compliance hraniční", "poor": "compliance nedostatečná"}
        sections.append(
            _sec(
                "nalez",
                "Nález",
                f"Kontrola PAP terapie. Přístroj {dev.get('manufacturer', '')} {dev.get('model', '')}, "
                f"režim {dev.get('mode', '')}. Průměrná délka používání ≥ 4 h: {fmt(s['pct_ge4h'])} % nocí, "
                f"průměrně {fmt(s['avg_usage_h_all'])} h – {compliance[s['category']]}. "
                f"rAHI {fmt(s['ahi_mean'])}/h. Únik P95 {fmt(s['leak_p95_l_min'])} l/min.",
            )
        )
        pre = store.latest_precheck(v.id, (datetime.now(UTC) - timedelta(days=15)).isoformat(timespec="seconds"))
        if pre:
            pl = pre["payload"]
            from app.routers.precheck import PROBLEMS  # popisky potíží z dotazníku před kontrolou
            sections.append(_sec(
                "predkontrola", "Subjektivně (dotazník pacienta před kontrolou)",
                f"ESS {pl['ess_total']} b. ({pl['ess_label']}). "
                + (f"Potíže s léčbou: {', '.join(PROBLEMS.get(p, p) for p in pl['problems'])}. " if pl["problems"]
                   else "Potíže s léčbou neuvádí. ")
                + (f"Poznámka pacienta: {pl['note']}" if pl.get("note") else "")))
            sources.append(f"QuestionnaireResponse/{v.id}-precheck-{pre['id']}")
        ess = d.get("ess_last")
        anthro = d.get("anthropometry") or {}
        sections.append(
            _sec(
                "objektivne",
                "Objektivně",
                (f"ESS {ess} b. " if ess is not None else "ESS: údaj chybí. ")
                + (f"Váha {fmt(anthro.get('weight_kg'))} kg." if anthro.get("weight_kg") else ""),
            )
        )
        due = [k for k, x in (d.get("entitlements") or {}).items() if x["entitled_now"]]
        if pre:  # pacient si vybral jen komponenty, které skutečně potřebuje (jen z těch, na které má nárok)
            due = [k for k in due if k in pre["payload"]["components"]]
        rec = ["Pacient poučen o nutnosti používání přístroje více než 4 h denně."]
        if due:
            names = ", ".join(COMPONENT_CS.get(x, x) for x in due)
            rec.append(f"Vzniká nárok na náhradní komponenty: {names} (spoluúčast 10 %)."
                       if not pre else f"Pacient si přeje a má nárok na komponenty: {names} (spoluúčast 10 %).")
        elif pre:
            rec.append("Pacient si nepřeje žádné náhradní komponenty.")
        if s["category"] != "good":
            rec.append("Nedostatečné užívání: probrat potíže s maskou a tlakem, zvážit edukaci a kontrolu za 1 měsíc.")
        if d.get("next_visit"):
            nv = date.fromisoformat(d["next_visit"])
            rec.append(f"Příští kontrola {nv.day}. {nv.month}. {nv.year}.")
        vzp = s["vzp_code"]
        rec.append(f"Signální kód VZP (návrh): {vzp['code']} – {vzp['text']}.")
        sections.append(_sec("doporuceni", "Doporučení", " ".join(rec)))
        sources += [f"Device/{v.id}-pap-1"]
    title = TEMPLATES[template]
    return {
        "patient_id": v.id,
        "template": template,
        "status": "draft",
        "title": title,
        "sections": sections,
        "tables": tables,
        "text_mono": "",
        "warnings": warnings,
        "provenance": {"sources": sources, "ai_model": None},
        "display": v.display,
    }


def rebuild_text(report: dict, display: str) -> str:
    secs = report["sections"]
    body = [s for s in secs if s["key"] not in ("zaver", "doporuceni")]
    tail = [s for s in secs if s["key"] in ("zaver", "doporuceni")]
    return (
        f"{report['title']}\n{display}\n\n"
        + "\n\n".join(f"{s['title']}:\n{s['text']}" for s in body)
        + "\n\n"
        + "\n\n".join(mono_table(t) for t in report["tables"])
        + "\n\n"
        + "\n\n".join(f"{s['title']}:\n{s['text']}" for s in tail)
        + "\n"
    )
