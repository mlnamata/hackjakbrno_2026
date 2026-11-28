#!/usr/bin/env python3
"""Generátor syntetické kohorty SomnoFlow → FHIR R4 transaction bundly (jen stdlib, deterministický).

    python3 scripts/generate_synthetic.py            # zapíše data/synthetic/bundles/*.json + summary.json
    python3 scripts/generate_synthetic.py --check    # jen vygeneruje do paměti a ověří strukturu (CI)

Model a ID: docs/05_FHIR_MODEL.md. S001 a S002 přesně podle data/extrahovano/*.json.
Všechno je syntetické (meta.tag synthetic), RČ záměrně s neplatnou kontrolní číslicí.
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/synthetic/bundles"
TODAY = date(2026, 11, 27)
BASE = "https://somnoflow.example.org/fhir"
CS = f"{BASE}/CodeSystem/sleep-metric"
TAG = {"system": f"{BASE}/tag", "code": "synthetic"}
LOINC, UCUM, ICD10 = "http://loinc.org", "http://unitsofmeasure.org", "http://hl7.org/fhir/sid/icd-10"
RCIS = "https://ncez.mzcr.cz/fhir/sid/rcis"
SEED = 20261127


def _last_sunday(year: int, month: int) -> date:
    d = date(year, month, 31)
    return d - timedelta(days=(d.weekday() + 1) % 7)


def iso(dt: datetime) -> str:
    """Místní čas Europe/Prague s offsetem (FHIR dateTime s časem musí mít zónu, IRIS to vynucuje).
    ponytail: pravidlo EU letního času místo zoneinfo, které bez balíčku tzdata (Windows, slim image) nefunguje."""
    summer = _last_sunday(dt.year, 3) <= dt.date() < _last_sunday(dt.year, 10)
    return dt.replace(tzinfo=timezone(timedelta(hours=2 if summer else 1))).isoformat()


FIRST_M = ["Jan", "Petr", "Josef", "Pavel", "Martin", "Tomáš", "Jiří", "Miroslav", "Zdeněk", "Václav", "Karel", "Milan"]
FIRST_F = ["Jana", "Marie", "Eva", "Hana", "Anna", "Lenka", "Věra", "Alena", "Lucie", "Ivana", "Kateřina", "Jitka"]
LAST_M = ["Novák", "Svoboda", "Dvořák", "Černý", "Procházka", "Kučera", "Veselý", "Horák", "Pokorný", "Marek",
          "Pospíšil", "Hájek", "Jelínek", "Král", "Beneš", "Fiala", "Sedláček", "Doležal"]
LAST_F = ["Nováková", "Svobodová", "Dvořáková", "Černá", "Procházková", "Kučerová", "Veselá", "Horáková", "Pokorná",
          "Marková", "Pospíšilová", "Hájková", "Jelínková", "Králová", "Benešová", "Fialová", "Sedláčková", "Doležalová"]

# Příběhy pro demo (docs/05 §5, docs/12): pevně přiřazené ID
STORIES = {"S011": "declining", "S012": "declining", "S013": "declining", "S014": "declining", "S015": "declining",
           "S016": "leaky", "S017": "leaky", "S018": "rising_ahi", "S019": "missing", "S020": "entitlement",
           "S021": "entitlement", "S022": "entitlement"}


def ref(rtype: str, rid: str) -> dict:
    return {"reference": f"{rtype}/{rid}"}


def qty(value: float, unit: str, code: str | None = None) -> dict:
    return {"value": round(value, 2), "unit": unit, "system": UCUM, "code": code or unit}


# = pi/backend/app/fhir/codes.py LOINC_ALIAS (docs/05 §3): LOINC jako 2. coding jen při přesné shodě
LOINC_ALIAS = {"odi": ("90567-9", "Oxygen desaturation index"), "rdi": ("90566-1", "Respiratory disturbance index"),
               "neck-circ": ("56074-8", "Circumference Neck"),
               "waist-circ": ("8280-0", "Waist Circumference at umbilicus by Tape measure")}


def obs(rid: str, pid: str, code: tuple[str, str, str], when: str, category: str, **kw) -> dict:
    system, c, display = code
    coding = [{"system": system, "code": c, "display": display}]
    if system == CS and c in LOINC_ALIAS:
        coding.append({"system": LOINC, "code": LOINC_ALIAS[c][0], "display": LOINC_ALIAS[c][1]})
    return {"resourceType": "Observation", "id": rid, "meta": {"tag": [TAG]}, "status": "final",
            "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/observation-category",
                                      "code": category}]}],
            "code": {"coding": coding, "text": display},
            "subject": ref("Patient", pid), "effectiveDateTime": when, **kw}


def m(code: str, display: str) -> tuple[str, str, str]:
    return (CS, code, display)


def fake_rc(rng: random.Random, sex: str, birth: date) -> str:
    """RČ ve správném formátu, ale s NEPLATNOU kontrolní číslicí (nemůže patřit skutečné osobě)."""
    mm = birth.month + (50 if sex == "female" else 0)
    base = f"{birth.year % 100:02d}{mm:02d}{birth.day:02d}{rng.randint(0, 999):03d}"
    valid = int(base) % 11 % 10
    return f"{base[:6]}/{base[6:]}{(valid + 1 + rng.randint(0, 8)) % 10}"


def patient(pid: str, sex: str, birth: date, name: tuple[str, str] | None, rc: str | None) -> dict:
    p = {"resourceType": "Patient", "id": pid, "meta": {"tag": [TAG]},
         "identifier": [{"system": f"{BASE}/sid/pseudonym", "value": pid}], "gender": sex,
         "birthDate": birth.isoformat()}
    if rc:
        p["identifier"].append({"system": RCIS, "value": rc.replace("/", "")})
    if name:
        p["name"] = [{"family": name[1], "given": [name[0]]}]
    return p


def condition(pid: str, n: int, icd: str, text: str, onset: date, note: str | None = None) -> dict:
    c = {"resourceType": "Condition", "id": f"{pid}-dg-{n}", "meta": {"tag": [TAG]},
         "clinicalStatus": {"coding": [{"system": "http://terminology.hl7.org/CodeSystem/condition-clinical",
                                        "code": "active"}]},
         "code": {"coding": [{"system": ICD10, "code": icd, "display": text}], "text": text},
         "subject": ref("Patient", pid), "onsetDateTime": onset.isoformat()}
    if note:
        c["note"] = [{"text": note}]
    return c


def ess_resources(pid: str, when: datetime, total: int, rng: random.Random) -> list[dict]:
    answers = [0] * 8
    left = total
    for i in rng.sample(range(8), 8):  # rozdělí součet do 8 položek po 0–3
        v = min(3, left)
        answers[i] = v
        left -= v
    ts = when.strftime("%Y%m%d%H%M%S")
    at = iso(when)
    qr_id = f"{pid}-ess-{ts}"
    qr = {"resourceType": "QuestionnaireResponse", "id": qr_id, "meta": {"tag": [TAG]},
          "questionnaire": f"{BASE}/Questionnaire/ess-cz|1.0", "status": "completed",
          "subject": ref("Patient", pid), "authored": at,
          "item": [{"linkId": f"ess-{i + 1}", "answer": [{"valueInteger": a}]} for i, a in enumerate(answers)]
          + [{"linkId": "ess-total", "answer": [{"valueInteger": total}]}]}
    o = obs(f"{pid}-esstotal-{ts}", pid, m("ess-total", "Epworthská škála spavosti – celkové skóre"), at, "survey",
            valueInteger=total, derivedFrom=[ref("QuestionnaireResponse", qr_id)])
    return [qr, o]


def followup_ess(pid: str, issued: date, after: datetime, value: int) -> list[dict]:
    """Průběžné dotazníky z aplikace (docs/29): kolo každých 90 dní od výdeje, vyplní asi 70 % pacientů.
    Hodnoty kolem posledního skóre (poslední vyplněné = přesně ono), ať se nezmění varování ESS mezi
    posledními dvěma dotazníky. Vlastní RNG: neposune zbytek kohorty."""
    r = random.Random(f"{pid}-followup")
    out, k, picked = [], 1, []
    while (due := issued + timedelta(days=90 * k)) < TODAY - timedelta(days=5):
        when = datetime.combine(due + timedelta(days=r.randint(0, 6)), datetime.min.time()).replace(hour=19, minute=r.randint(0, 59))
        if when > after and when.date() < TODAY - timedelta(days=4) and r.random() < 0.7:
            picked.append(when)
        k += 1
    for i, when in enumerate(picked):
        v = value if i == len(picked) - 1 else max(0, min(24, value + r.choice([-1, 0, 1])))
        out += ess_resources(pid, when, v, r)
    return out


def anthropometry(pid: str, when: datetime, height: float, weight: float, neck: float | None) -> list[dict]:
    ts, at = when.strftime("%Y%m%d%H%M%S"), iso(when)
    out = [obs(f"{pid}-height-{ts}", pid, (LOINC, "8302-2", "Body height"), at, "vital-signs",
               valueQuantity=qty(height, "cm")),
           obs(f"{pid}-weight-{ts}", pid, (LOINC, "29463-7", "Body weight"), at, "vital-signs",
               valueQuantity=qty(weight, "kg")),
           obs(f"{pid}-bmi-{ts}", pid, (LOINC, "39156-5", "Body mass index (BMI) [Ratio]"), at, "vital-signs",
               valueQuantity=qty(round(weight / (height / 100) ** 2, 1), "kg/m2"))]
    if neck:
        out.append(obs(f"{pid}-neck-{ts}", pid, m("neck-circ", "Obvod krku"), at, "exam", valueQuantity=qty(neck, "cm")))
    return out


def diagnostic(pid: str, kind: str, day: date, values: dict[str, tuple[float, str]], conclusion: str) -> list[dict]:
    rid = f"{pid}-{kind}-{day.strftime('%Y%m%d')}"
    when = iso(datetime.combine(day, datetime.min.time()).replace(hour=6))
    names = {"ahi": "Apnoe-hypopnoe index (AHI)", "odi": "Oxygen desaturation index (ODI)",
             "t90": "Čas se SpO2 < 90 % (T90)", "si": "Snore index", "spo2-mean": "Průměrná SpO2",
             "spo2-min": "Minimální SpO2", "oa-index": "Obstrukční apnoe index", "ca-index": "Centrální apnoe index",
             "hypopnea-index": "Hypopnoe index", "tst": "Celková doba spánku (TST)", "rdi": "RDI"}
    observations = [obs(f"{rid}-{k}", pid, m(k, names.get(k, k)), when, "procedure", valueQuantity=qty(v, u))
                    for k, (v, u) in values.items()]
    report = {"resourceType": "DiagnosticReport", "id": rid, "meta": {"tag": [TAG]}, "status": "final",
              "code": {"coding": [{"system": CS, "code": kind,
                                   "display": "Polygrafie" if kind == "pg" else "Polysomnografie"}],
                       "text": "Limitovaná polygrafie" if kind == "pg" else "Polysomnografie"},
              "subject": ref("Patient", pid), "effectiveDateTime": when, "issued": when,
              "result": [ref("Observation", o["id"]) for o in observations], "conclusion": conclusion}
    return [report, *observations]


def device(pid: str, model: str, maker: str, mode: str, pmin: float, pmax: float | None, issued: date,
           sn: str | None = None) -> list[dict]:
    dev = {"resourceType": "Device", "id": f"{pid}-pap-1", "meta": {"tag": [TAG]}, "status": "active",
           "manufacturer": maker, "deviceName": [{"name": model, "type": "model-name"}],
           "type": {"text": f"PAP přístroj ({mode})"},
           "property": [{"type": {"text": "Režim"}, "valueCode": [{"text": mode}]},
                        {"type": {"text": "Tlak min"}, "valueQuantity": [qty(pmin, "cm[H2O]")]}],
           "patient": ref("Patient", pid)}
    if pmax:
        dev["property"].append({"type": {"text": "Tlak max"}, "valueQuantity": [qty(pmax, "cm[H2O]")]})
    if sn:
        dev["serialNumber"] = sn
    use = {"resourceType": "DeviceUseStatement", "id": f"{pid}-papuse-1", "meta": {"tag": [TAG]}, "status": "active",
           "subject": ref("Patient", pid), "device": ref("Device", f"{pid}-pap-1"),
           "timingPeriod": {"start": issued.isoformat()}}
    return [dev, use]


def night(pid: str, day: date, usage: float, ahi: float, leak95: float, pmed: float, humid: bool) -> dict:
    comps = [("pap-usage", "Užití za noc", qty(usage, "h")), ("pap-ahi", "Reziduální AHI", qty(ahi, "/h")),
             ("pap-leak-p95", "Únik P95", qty(leak95, "L/min")),
             ("pap-pressure-median", "Tlak medián", qty(pmed, "cm[H2O]"))]
    o = obs(f"{pid}-papnight-{day.strftime('%Y%m%d')}", pid, m("pap-night", "Noc PAP terapie"),
            day.isoformat(), "therapy",
            component=[{"code": {"coding": [{"system": CS, "code": c, "display": d}]}, "valueQuantity": v}
                       for c, d, v in comps]
            + [{"code": {"coding": [{"system": CS, "code": "pap-humidifier", "display": "Zvlhčovač"}]},
                "valueBoolean": humid}])
    return o


def encounter(pid: str, when: datetime, kind: str, inpatient: bool = False) -> dict:
    cls = ("IMP", "inpatient encounter") if inpatient else ("AMB", "ambulatory")
    return {"resourceType": "Encounter", "id": f"{pid}-enc-{when.strftime('%Y%m%d')}", "meta": {"tag": [TAG]},
            "status": "finished",
            "class": {"system": "http://terminology.hl7.org/CodeSystem/v3-ActCode", "code": cls[0], "display": cls[1]},
            "type": [{"text": kind}], "subject": ref("Patient", pid), "period": {"start": iso(when)}}


def appointment(pid: str, when: datetime, text: str) -> dict:
    return {"resourceType": "Appointment", "id": f"{pid}-appt-{when.strftime('%Y%m%d')}", "meta": {"tag": [TAG]},
            "status": "booked", "description": text, "start": iso(when),
            "end": iso(when + timedelta(minutes=20)),
            "participant": [{"actor": ref("Patient", pid), "status": "accepted"}]}


def next_control(pid: str, issued: date) -> datetime:
    """1. kontrola ~2 měsíce po výdeji PAP, pak 1× ročně (VZP, docs/05 §4.4 visit_due); jen pracovní dny."""
    d = issued + timedelta(days=60)
    while d <= TODAY:
        d += timedelta(days=365)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    slot = random.Random(f"{pid}-slot").randint(0, 15)  # vlastní RNG: neposune hlavní kohortu
    return datetime.combine(d, datetime.min.time()).replace(hour=8 + slot // 3, minute=(slot % 3) * 20)


def communication(pid: str, when: datetime, text: str) -> dict:
    return {"resourceType": "Communication", "id": f"{pid}-notif-{when.strftime('%Y%m%d%H%M%S')}",
            "meta": {"tag": [TAG]}, "status": "completed",
            "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/communication-category",
                                      "code": "reminder"}]}],
            "medium": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/v3-ParticipationMode",
                                    "code": "ELECTRONIC", "display": "app"}], "text": "app"}],
            "subject": ref("Patient", pid), "recipient": [ref("Patient", pid)], "sent": iso(when),
            "payload": [{"contentString": text}]}


NOTE_TEXT = {  # klinický komentář podle příběhu (docs/05 §5); čísla doplní control_note z nocí
    "good": "Přístroj používá pravidelně, s maskou bez potíží, úniky neguje. Subjektivně lepší spánek, méně únavy přes den. "
            "Pokračovat v terapii beze změny nastavení.",
    "entitlement": "Přístroj používá pravidelně, je spokojen. Vzniká nárok na náhradní komponenty (maska, filtry, hadice), "
                   "vypsány poukazy, spoluúčast 10 %.",
    "leaky": "Pacient udává úniky vzduchu kolem masky a suchost v ústech, partnerka slyší syčení. Vysoký únik, maska "
             "pravděpodobně netěsní nebo je špatná velikost. Doporučena výměna masky, edukace nasazení, kontrola těsnění.",
    "declining": "Pacient udává nepohodlí s maskou a obtížné usínání s přístrojem, v posledních týdnech používá jen "
                 "nepravidelně. Edukace, zvážit jinou masku a delší rampu, telefonická kontrola za 14 dní.",
    "poor": "Používání pod doporučené 4 hodiny za noc. Motivační rozhovor, upozorněn na riziko odebrání přístroje "
            "při nedostatečném užívání (VZP).",
    "rising_ahi": "Reziduální AHI v posledních týdnech stoupá. Zvážit úpravu tlaku nebo kontrolní titraci, "
                  "vyloučit centrální apnoe a únik.",
    "missing": "Z přístroje nepřicházejí data z cloudu, pravděpodobně výpadek modemu. Ověřit připojení přístroje "
               "a domluvit přenos dat z SD karty.",
}


def control_note(pid: str, story: str, nights: list[dict], day: date, text: str | None = None) -> dict:
    """Syntetická zpráva z kontroly PAP (DocumentReference, text/plain) = korpus pro IRIS Vector Search (#47)."""
    since = (day - timedelta(days=30)).isoformat()
    win = [n for n in nights if since <= n["effectiveDateTime"][:10] < day.isoformat()]
    c = [{x["code"]["coding"][0]["code"]: x.get("valueQuantity", {}).get("value") for x in n["component"]} for n in win]
    used = [x for x in c if x["pap-usage"]]
    if text is None:
        if used:
            avg = sum(x["pap-usage"] for x in used) / len(used)
            pct = 100 * sum(x["pap-usage"] >= 4 for x in c) / max(1, len(c))
            ahi = sum(x["pap-ahi"] for x in used) / len(used)
            leak = sum(x["pap-leak-p95"] for x in used) / len(used)
            stats = (f"Za posledních {len(c)} nocí použito {len(used)}, průměrně {avg:.1f} h za noc, "
                     f"{pct:.0f} % nocí ≥ 4 h. Reziduální AHI {ahi:.1f}/h, únik P95 {leak:.0f} l/min.")
        else:
            stats = "Za posledních 30 nocí nejsou k dispozici data z přístroje."
        if story == "missing" and nights:
            stats += f" Poslední data z přístroje {nights[-1]['effectiveDateTime'][:10]}."
        text = f"Kontrola PAP terapie (telemonitoring). {stats} {NOTE_TEXT.get(story, NOTE_TEXT['good'])}"
    body = base64.b64encode(text.encode("utf-8")).decode()
    return {"resourceType": "DocumentReference", "id": f"{pid}-rep-{day.strftime('%Y%m%d')}-01-txt",
            "meta": {"tag": [TAG]}, "status": "current", "docStatus": "final",
            "type": {"text": "Zpráva z kontroly PAP terapie"}, "subject": ref("Patient", pid),
            "date": iso(datetime.combine(day, datetime.min.time()).replace(hour=11)),
            "description": "Zpráva z kontroly PAP terapie",
            "content": [{"attachment": {"contentType": "text/plain; charset=utf-8", "data": body,
                                        "title": "Zpráva z kontroly PAP terapie"}}]}


def nights_for(pid: str, story: str, start: date, end: date, rng: random.Random, pmed: float) -> list[dict]:
    out, n_days = [], (end - start).days + 1
    for i in range(n_days):
        day = start + timedelta(days=i)
        frac = i / max(1, n_days - 1)
        usage, ahi, leak = rng.gauss(6.4, 0.9), abs(rng.gauss(1.8, 0.8)), abs(rng.gauss(8, 4))
        if story == "declining":
            usage = 6.5 - 5.5 * max(0.0, (frac - 0.55) / 0.45) + rng.gauss(0, 0.6)
            if end - day <= timedelta(days=2):
                usage = rng.uniform(0, 2.5)  # poslední 3 noci < 4 h → varování non_use
        elif story == "poor":
            usage = rng.gauss(3.2, 1.6) if rng.random() > 0.35 else 0
        elif story == "leaky":
            leak = 25 + abs(rng.gauss(6, 4))  # vždy nad prahem 24 l/min (high_leak, docs/05 §4.4)
        elif story == "rising_ahi":
            ahi = 2 + 11 * frac + rng.gauss(0, 1.2)
        elif story == "missing" and end - day < timedelta(days=9):
            continue  # žádná data z cloudu 9 dní
        if story in ("good", "entitlement", "leaky", "rising_ahi", "missing") and rng.random() < 0.06:
            usage = 0
        usage = max(0.0, min(10.5, usage))
        if usage == 0:
            out.append(night(pid, day, 0, 0, 0, 0, False))
            continue
        out.append(night(pid, day, usage, max(0.0, ahi), leak, pmed + rng.gauss(0, 0.4), rng.random() < 0.7))
    return out


def synthetic_patient(idx: int, rng: random.Random) -> tuple[str, list[dict], dict]:
    pid = f"S{idx:03d}"
    story = STORIES.get(pid) or rng.choices(["good", "poor", "none"], weights=[62, 18, 20])[0]
    sex = "male" if rng.random() < 0.65 else "female"
    age = int(min(85, max(25, rng.gauss(60, 11))))
    birth = date(TODAY.year - age, rng.randint(1, 12), rng.randint(1, 28))
    name = (rng.choice(FIRST_M), rng.choice(LAST_M)) if sex == "male" else (rng.choice(FIRST_F), rng.choice(LAST_F))
    res = [patient(pid, sex, birth, name, fake_rc(rng, sex, birth))]
    height = rng.gauss(178, 7) if sex == "male" else rng.gauss(165, 6)
    bmi = min(48, max(21, rng.gauss(31, 5)))
    weight = bmi * (height / 100) ** 2
    neck = rng.gauss(43, 2.5) if sex == "male" else rng.gauss(37, 2)
    if story == "entitlement":
        dg_day = date(2025, rng.randint(6, 9), rng.randint(1, 28))
    else:
        dg_day = TODAY - timedelta(days=rng.randint(130, 640))
    severity = rng.choices(["mild", "moderate", "severe"], weights=[25, 35, 40])[0]
    if story != "none" and severity == "mild":
        severity = "moderate"
    ahi = {"mild": rng.uniform(5.5, 15), "moderate": rng.uniform(15.5, 30), "severe": rng.uniform(31, 75)}[severity]
    odi = ahi * rng.uniform(0.75, 0.95)
    t90 = min(60, ahi * rng.uniform(0.2, 0.6))
    ess0 = int(min(24, max(0, rng.gauss(11, 4))))
    when0 = datetime.combine(dg_day - timedelta(days=1), datetime.min.time()).replace(hour=9, minute=rng.randint(0, 59))
    res += ess_resources(pid, when0, ess0, rng)
    res += anthropometry(pid, when0, round(height, 1), round(weight, 1), round(neck, 1))
    res.append(encounter(pid, when0, "vstupní vyšetření"))
    sev_cs = {"mild": "lehkého", "moderate": "středního", "severe": "těžkého"}[severity]
    res += diagnostic(pid, "pg", dg_day, {"ahi": (round(ahi, 1), "/h"), "odi": (round(odi, 1), "/h"),
                                          "t90": (round(t90, 1), "%"), "spo2-mean": (round(rng.uniform(88, 95), 1), "%"),
                                          "spo2-min": (round(rng.uniform(62, 86)), "%"),
                                          "si": (round(rng.uniform(2, 40), 1), "%")},
                      f"Syndrom obstrukční spánkové apnoe {sev_cs} stupně, AHI {ahi:.1f}/h.")
    n = 1
    res.append(condition(pid, n, "G47.3", "Syndrom obstrukční spánkové apnoe", dg_day, f"AHI {ahi:.1f}/h"))
    for icd, text, prev in (("I10", "Arteriální hypertenze", 0.635), ("E11", "Diabetes mellitus 2. typu", 0.265),
                            ("I48", "Fibrilace síní", 0.08)):
        if rng.random() < prev:
            n += 1
            res.append(condition(pid, n, icd, text, dg_day - timedelta(days=rng.randint(200, 3000))))
    # E66 vykázaná jen u části obézních (VoZP: 10,5 % kohorty, docs/15)
    if bmi >= 30:
        onset = dg_day - timedelta(days=rng.randint(200, 3000))  # rng volat vždy, jinak se posune zbytek kohorty
        if random.Random(f"{pid}-e66").random() < 0.25:
            n += 1
            res.append(condition(pid, n, "E66", "Obezita", onset))
    meta = {"id": pid, "sex": sex, "age": age, "severity": severity, "ahi": round(ahi, 1), "story": story}
    if story == "none":
        return pid, res, meta
    issued = dg_day + timedelta(days=int(min(400, max(14, rng.lognormvariate(math.log(85), 0.45)))))
    if story in ("declining", "leaky", "rising_ahi", "missing"):
        issued = min(issued, TODAY - timedelta(days=120))
    if issued >= TODAY - timedelta(days=10):
        issued = TODAY - timedelta(days=40)
    if story == "entitlement":  # nárok na komponenty (1 rok od výdeje) vznikl v posledních ~2 týdnech
        issued = TODAY - timedelta(days=366 + idx % 14)
    resmed = rng.random() < 0.6
    pmin = round(rng.uniform(5, 8), 1)
    res += device(pid, "AirSense 10 AutoSet" if resmed else "prisma SMART max", "ResMed" if resmed else "Löwenstein",
                  "APAP", pmin, pmin + rng.choice([4, 5, 6, 7]), issued)
    res += diagnostic(pid, "psg", issued - timedelta(days=2), {"ahi": (round(rng.uniform(0.1, 4), 1), "/h"),
                                                               "tst": (round(rng.uniform(300, 420)), "min")},
                      "Titrace s dobrým efektem v režimu AutoCPAP.")
    res.append(encounter(pid, datetime.combine(issued - timedelta(days=2), datetime.min.time()).replace(hour=19),
                         "titrace PAP (PSG)", inpatient=True))
    res.append(appointment(pid, next_control(pid, issued), "Kontrola PAP terapie"))
    start = max(issued, TODAY - timedelta(days=90))
    res += nights_for(pid, story, start, TODAY - timedelta(days=1), rng, pmin + 2)
    good = story in ("good", "entitlement", "leaky")
    ess1 = max(0, ess0 - (rng.randint(3, 7) if good else rng.randint(0, 2)))
    when1 = datetime.combine(issued + timedelta(days=rng.randint(30, 60)), datetime.min.time()).replace(hour=10)
    if when1.date() < TODAY:
        res += ess_resources(pid, when1, ess1, rng)
        res.append(encounter(pid, when1, "kontrola PAP"))
    res += followup_ess(pid, issued, when1, ess1)
    if story == "declining":
        res += ess_resources(pid, datetime.combine(TODAY - timedelta(days=3), datetime.min.time()).replace(hour=8),
                             min(24, ess1 + 4), rng)
        # notifikace z pacientské aplikace po 2. krátké noci (docs/05 §3, pravidlo #28)
        res.append(communication(pid, datetime.combine(TODAY - timedelta(days=1), datetime.min.time()).replace(hour=9),
                                 "Přístroj jste 2 noci po sobě používal(a) méně než 4 hodiny. "
                                 "Pokud máte potíže s maskou nebo tlakem, ozvěte se prosím spánkové ambulanci."))
    nights = [r for r in res if "-papnight-" in r["id"]]
    recent = story in ("declining", "missing")  # stav, který vznikl v posledních dnech → zpráva ze včerejška
    res.append(control_note(pid, story, nights, TODAY - timedelta(days=1 if recent else 3 + idx % 20)))
    meta.update({"device_issued": issued.isoformat(), "device": "ResMed" if resmed else "Löwenstein"})
    return pid, res, meta


# --- Modul domácí neinvazivní ventilace (docs/30): ukázka, že nový obor = nová měření z cloudu + pravidla.
NIV_PATIENTS = [  # pid, pohlaví, rok, jméno, diagnóza, příběh
    ("S080", "male", 1951, ("Jaroslav", "Bednář"), ("J44.1", "CHOPN s akutní exacerbací v anamnéze"), "good"),
    ("S081", "female", 1962, ("Marie", "Šťastná"), ("E66.2", "Obezita s alveolární hypoventilací"), "low_spo2"),
    ("S082", "male", 1958, ("Ladislav", "Krejčí"), ("G71.0", "Svalová dystrofie, hypoventilace"), "poor"),
]


def niv_patient(pid: str, sex: str, year: int, name: tuple[str, str], dg: tuple[str, str], story: str):
    rng = random.Random(f"{pid}-niv")
    birth = date(year, rng.randint(1, 12), rng.randint(1, 28))
    res = [patient(pid, sex, birth, name, fake_rc(rng, sex, birth))]
    start = TODAY - timedelta(days=rng.randint(200, 500))
    res.append(condition(pid, 1, dg[0], dg[1], start - timedelta(days=rng.randint(30, 400))))
    res.append(condition(pid, 2, "J96.1", "Chronické respirační selhání", start - timedelta(days=20)))
    ipap = rng.choice([16, 18, 20, 22])
    res.append({"resourceType": "Device", "id": f"{pid}-niv-1", "meta": {"tag": [TAG]}, "status": "active",
                "manufacturer": "ResMed", "deviceName": [{"name": "Lumis 150 VPAP ST", "type": "model-name"}],
                "type": {"text": "NIV ventilátor (ST)"},
                "property": [{"type": {"text": "Režim"}, "valueCode": [{"text": "ST"}]},
                             {"type": {"text": "IPAP"}, "valueQuantity": [qty(ipap, "cm[H2O]")]},
                             {"type": {"text": "EPAP"}, "valueQuantity": [qty(rng.choice([5, 6, 7]), "cm[H2O]")]}],
                "patient": ref("Patient", pid)})
    res.append(encounter(pid, datetime.combine(start, datetime.min.time()).replace(hour=9), "zahájení domácí NIV"))
    res.append(appointment(pid, datetime.combine(TODAY + timedelta(days=rng.randint(10, 60)), datetime.min.time())
                           .replace(hour=10), "Kontrola domácí ventilace"))
    for i in range(90, 0, -1):
        day = TODAY - timedelta(days=i)
        if story == "poor" and rng.random() < 0.45:
            continue  # noc bez ventilace: žádný záznam z přístroje
        usage = max(0.5, rng.gauss(7.2 if story != "poor" else 3.6, 1.0))
        spo2 = rng.gauss(86 if story == "low_spo2" else 92.5, 1.2)
        comps = [("niv-usage", "Užití za noc", qty(usage, "h")), ("niv-spo2-mean", "SpO2 průměr", qty(spo2, "%")),
                 ("niv-vt", "Dechový objem", qty(rng.gauss(480, 40), "mL")),
                 ("niv-rr", "Dechová frekvence", qty(rng.gauss(17 if story != "low_spo2" else 22, 1.5), "/min")),
                 ("niv-leak", "Únik", qty(max(0, rng.gauss(48 if story == "poor" else 18, 6)), "L/min")),
                 ("niv-ipap", "Tlak IPAP", qty(ipap, "cm[H2O]"))]
        res.append(obs(f"{pid}-nivnight-{day.strftime('%Y%m%d')}", pid, m("niv-night", "Noc domácí ventilace"),
                       day.isoformat(), "therapy",
                       component=[{"code": {"coding": [{"system": CS, "code": c, "display": d}]}, "valueQuantity": v}
                                  for c, d, v in comps]))
    meta = {"id": pid, "sex": sex, "age": TODAY.year - year, "module": "niv", "story": story}
    return pid, res, meta


def s001() -> tuple[str, list[dict], dict]:
    src = json.loads((ROOT / "data/extrahovano/S001_diagnostika_a_titrace.json").read_text(encoding="utf-8"))
    pid, rng = "S001", random.Random(1)
    dg, tit = src["vysetreni_1_diagnostika"], src["vysetreni_2_titrace"]
    res = [patient(pid, "female", date(1954, 3, 1), ("Alena", "Hrubá"), "545301/4170")]  # fiktivní identita z PDF
    pg_day, psg_day, issued = date(2026, 10, 30), date(2026, 11, 10), date(2026, 11, 12)
    res += ess_resources(pid, datetime(2026, 10, 29, 9, 30), dg["ess"], random.Random(8))
    a = dg["antropometrie"]
    res += anthropometry(pid, datetime(2026, 10, 29, 9, 35), a["vyska_cm"], a["vaha_kg"], a["obvod_krku_cm"])
    s = dg["spo2_tf"]
    rows = {r["udalost"]: r for r in dg["respiracni_udalosti"]["radky"]}
    res += diagnostic(pid, "pg", pg_day, {
        "ahi": (dg["prehled"]["ahi"], "/h"), "odi": (dg["prehled"]["odi"], "/h"), "t90": (s["spo2_pod_90_pct"], "%"),
        "si": (dg["prehled"]["si_pct"], "%"), "spo2-mean": (s["spo2_prumer_pct"], "%"),
        "spo2-min": (s["spo2_min_pct"], "%"), "oa-index": (rows["Obstrukční (OA)"]["index_celkem_h"], "/h"),
        "ca-index": (rows["Centrální (CA)"]["index_celkem_h"], "/h"),
        "hypopnea-index": (rows["Hypopnoe"]["index_celkem_h"], "/h")}, dg["zaver"])
    for i, d in enumerate(src["diagnozy"], start=1):
        if d["mkn10"]:
            res.append(condition(pid, i, d["mkn10"], d["text"], pg_day, d.get("detail")))
    res += diagnostic(pid, "psg", psg_day, {"ahi": (tit["respiracni_na_terapii"]["ahi"], "/h"),
                                            "odi": (tit["respiracni_na_terapii"]["odi"], "/h"),
                                            "tst": (353, "min")}, tit["vysledek"])
    res += device(pid, "prisma SMART max", "Löwenstein", "APAP", 5, 11, issued)
    res += nights_for(pid, "good", issued, TODAY - timedelta(days=1), rng, 7.5)
    for i, med in enumerate(src["medikace"], start=1):
        concept = {"text": f"{med['nazev']} {med['sila']}"}
        if med["atc"]:  # FHIR nedovolí prázdné coding: [] (bez ATC jen text)
            concept["coding"] = [{"system": "http://www.whocc.no/atc", "code": med["atc"]}]
        res.append({"resourceType": "MedicationStatement", "id": f"{pid}-med-{i}", "meta": {"tag": [TAG]},
                    "status": "active", "subject": ref("Patient", pid), "medicationCodeableConcept": concept,
                    "dosage": [{"text": med["davkovani"]}]})
    res += [encounter(pid, datetime(2026, 10, 29, 9, 30), "vstupní vyšetření"),
            encounter(pid, datetime(2026, 11, 10, 19, 0), "titrace PAP (PSG)", inpatient=True),
            appointment(pid, next_control(pid, issued), "1. kontrola PAP terapie")]
    return pid, res, {"id": pid, "sex": "female", "age": 72, "severity": "severe", "ahi": 38.8, "story": "S001 podklad"}


def s002() -> tuple[str, list[dict], dict]:
    src = json.loads((ROOT / "data/extrahovano/S002_kontrola_PAP.json").read_text(encoding="utf-8"))
    pid, rng = "S002", random.Random(2)
    rep = src["report_prismacloud"]
    res = [patient(pid, "male", date(1966, 5, 1), ("Petr", "Kratochvíl"), "660501/2280")]  # fiktivní identita z PDF
    res.append(condition(pid, 1, "G47.3", "Zástava dýchání ve spánku (apnoe)", date(2022, 9, 1)))
    issued, end = date(2022, 11, 16), date(2026, 11, 15)
    res += device(pid, rep["pristroj"]["model"], "Löwenstein", "CPAP", round(7 * 1.01972, 1), None, issued,
                  rep["pristroj"]["sn"])
    # 365 nocí: 292 použito (291 ≥ 4 h, průměr užitých ~7:14 h), 210 se zvlhčením, AHI ~1, únik P95 7,5
    days = [end - timedelta(days=i) for i in range(365)][::-1]
    used = set(rng.sample(range(365), 292))
    short = rng.choice(sorted(used))
    humid = set(rng.sample(sorted(used), 210))
    for i, d in enumerate(days):
        if i not in used:
            res.append(night(pid, d, 0, 0, 0, 0, False))
            continue
        u = rng.uniform(2.5, 3.8) if i == short else min(10.5, max(4.2, rng.gauss(7.25, 0.9)))
        res.append(night(pid, d, u, abs(rng.gauss(1.0, 0.6)), abs(rng.gauss(4.5, 2.5)), 7.1, i in humid))
    # noci po reportu (16. 11. → včera), vlastní RNG: 365 nocí výše zůstává 1:1 s prismaCLOUD
    rng2 = random.Random("S002-after")
    for i in range(1, (TODAY - end).days):
        res.append(night(pid, end + timedelta(days=i), min(10.5, max(4.2, rng2.gauss(7.25, 0.9))),
                         abs(rng2.gauss(1.0, 0.6)), abs(rng2.gauss(4.5, 2.5)), 7.1, rng2.random() < 0.72))
    when = datetime(2026, 11, 16, 9, 30)
    res += ess_resources(pid, when, src["zprava_ambulantni"]["ess"], random.Random(9))
    z = src["zprava_ambulantni"]
    res.append(control_note(pid, "good", [], when.date(), " ".join(
        [z["typ"] + ".", z["nalez"], f"Compliance: {z['compliance']['hodnoceni']}, průměr užití {z['compliance']['prumer_uziti']},",
         f"rAHI {z['rahi_h']}/h, efekt {z['efekt']}. Nastavení: {z['nastaveni']}.", z["subj"], z["doporuceni"]])))
    res += [encounter(pid, when, "kontrola PAP (4 roky od výdeje)"),
            appointment(pid, datetime(2027, 12, 3, 9, 45), "Kontrola PAP terapie")]  # dle zprávy S002
    ts = when.strftime("%Y%m%d%H%M%S")
    res.append(obs(f"{pid}-weight-{ts}", pid, (LOINC, "29463-7", "Body weight"), iso(when), "vital-signs",
                   valueQuantity=qty(118, "kg")))
    return pid, res, {"id": pid, "sex": "male", "age": 60, "severity": None, "story": "S002 podklad (4 roky CPAP)"}


def bundle(resources: list[dict]) -> dict:
    return {"resourceType": "Bundle", "type": "transaction",
            "entry": [{"fullUrl": f"{r['resourceType']}/{r['id']}", "resource": r,
                       "request": {"method": "PUT", "url": f"{r['resourceType']}/{r['id']}"}} for r in resources]}


def check(resources: list[dict]) -> None:
    ids = set()
    for r in resources:
        key = f"{r['resourceType']}/{r['id']}"
        assert key not in ids, f"duplicitní {key}"
        assert all(ch.isalnum() or ch in "-." for ch in r["id"]) and len(r["id"]) <= 64, f"neplatné ID {key}"
        ids.add(key)
    for r in resources:
        for v in json.dumps(r).split('"reference": "')[1:]:
            target = v.split('"')[0]
            assert target in ids, f"{r['resourceType']}/{r['id']} odkazuje na neexistující {target}"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="jen vygenerovat a ověřit (CI)")
    ap.add_argument("--patients", type=int, default=60)
    args = ap.parse_args()
    rng = random.Random(SEED)
    generated = [s001(), s002()] + [synthetic_patient(i, rng) for i in range(10, 10 + args.patients)]
    generated += [niv_patient(*p) for p in NIV_PATIENTS]  # modul NIV (docs/30), vlastní RNG
    all_res = [r for _, res, _ in generated for r in res]
    check(all_res)
    summary = {"generated_for": TODAY.isoformat(), "patients": len(generated), "resources": len(all_res),
               "by_type": {}, "patients_meta": [m for _, _, m in generated]}
    for r in all_res:
        summary["by_type"][r["resourceType"]] = summary["by_type"].get(r["resourceType"], 0) + 1
    if args.check:
        print(json.dumps({k: v for k, v in summary.items() if k != "patients_meta"}, ensure_ascii=False, indent=1))
        return 0
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.json"):
        old.unlink()
    for pid, res, _ in generated:
        (OUT / f"{pid}.json").write_text(json.dumps(bundle(res), ensure_ascii=False), encoding="utf-8")
    (OUT.parent / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Zapsáno {len(generated)} bundlů ({len(all_res)} resources) do {OUT.relative_to(ROOT)}")
    print(json.dumps(summary["by_type"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
