#!/usr/bin/env python3
"""Generátor syntetické kohorty MediFlow → FHIR R4 transaction bundly (jen stdlib, deterministický).

    python3 scripts/generate_synthetic.py            # zapíše data/synthetic/bundles/*.json + summary.json
    python3 scripts/generate_synthetic.py --check    # jen vygeneruje do paměti a ověří strukturu (CI)
    python3 scripts/generate_synthetic.py --today 2026-11-27 --out /tmp/b   # jiný „dnešek“ a složka (testy backendu)

Model a ID: docs/05_FHIR_MODEL.md. S001 a S002 přesně podle data/extrahovano/*.json.
Všechno je syntetické (meta.tag synthetic), RČ záměrně s neplatnou kontrolní číslicí.
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import random
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/synthetic/bundles"
TODAY = date(2026, 12, 16)  # středa, den ukázky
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


def diagnostic(pid: str, kind: str, day: date, values: dict[str, tuple[float, str]], conclusion: str,
               tables: list | tuple = ()) -> list[dict]:
    rid = f"{pid}-{kind}-{day.strftime('%Y%m%d')}"
    when = iso(datetime.combine(day, datetime.min.time()).replace(hour=6))
    names = {"ahi": "Apnoe-hypopnoe index (AHI)", "odi": "Oxygen desaturation index (ODI)",
             "t90": "Čas se SpO2 < 90 % (T90)", "si": "Snore index", "spo2-mean": "Průměrná SpO2",
             "spo2-min": "Minimální SpO2", "oa-index": "Obstrukční apnoe index", "ca-index": "Centrální apnoe index",
             "hypopnea-index": "Hypopnoe index", "tst": "Celková doba spánku (TST)", "rdi": "RDI",
             "ma-index": "Smíšená apnoe index", "trt": "Doba záznamu (TRT)", "sleep-efficiency": "Efektivita spánku",
             "sleep-latency": "Spánková latence", "rem-latency": "REM latence", "waso": "Bdění po usnutí (WASO)"}
    observations = [obs(f"{rid}-{k}", pid, m(k, names.get(k, k)), when, "procedure", valueQuantity=qty(v, u))
                    for k, (v, u) in values.items()]
    for key, title, columns, rows in tables:  # kompletní tabulky ze zprávy, stejně jako import z Noxu (#80)
        observations += table_observations(pid, rid, when, key, title, columns, rows)
    report = {"resourceType": "DiagnosticReport", "id": rid, "meta": {"tag": [TAG]}, "status": "final",
              "code": {"coding": [{"system": CS, "code": kind,
                                   "display": "Polygrafie" if kind == "pg" else "Polysomnografie"}],
                       "text": "Limitovaná polygrafie" if kind == "pg" else "Polysomnografie"},
              "subject": ref("Patient", pid), "effectiveDateTime": when, "issued": when,
              "result": [ref("Observation", o["id"]) for o in observations], "conclusion": conclusion}
    return [report, *observations]


def device(pid: str, model: str, maker: str, mode: str, pmin: float, pmax: float | None, issued: date,
           sn: str | None = None, mask: str | None = None) -> list[dict]:
    dev = {"resourceType": "Device", "id": f"{pid}-pap-1", "meta": {"tag": [TAG]}, "status": "active",
           "manufacturer": maker, "deviceName": [{"name": model, "type": "model-name"}],
           "type": {"text": f"PAP přístroj ({mode})"},
           "property": [{"type": {"text": "Režim"}, "valueCode": [{"text": mode}]},
                        {"type": {"text": "Tlak min"}, "valueQuantity": [qty(pmin, "cm[H2O]")]}],
           "patient": ref("Patient", pid)}
    if pmax:
        dev["property"].append({"type": {"text": "Tlak max"}, "valueQuantity": [qty(pmax, "cm[H2O]")]})
    if mask:  # vždy až za režimem a tlaky: detail() čte property[0] jako režim
        dev["property"].append({"type": {"text": "Maska"}, "valueCode": [{"text": mask}]})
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
    return text_doc(pid, f"{pid}-rep-{day.strftime('%Y%m%d')}-01-txt",
                    datetime.combine(day, datetime.min.time()).replace(hour=11), "Zpráva z kontroly PAP terapie",
                    "Zpráva z kontroly PAP terapie", text)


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


# --- Podklady z PDF 02 (issue #80): tabulky PG/PSG, vitály, anamnéza, medikace, ORL a závěrečné zprávy.
# Všechno NOVÉ bere náhodu z vlastního random.Random(f"{pid}-reports"): hlavní RNG se nedotkne žádné původní
# hodnoty (příběhy S011–S022, ID i čísla zůstávají beze změny).
SNOMED, ATC = "http://snomed.info/sct", "http://www.whocc.no/atc"
ABSENT = {"coding": [{"system": "http://terminology.hl7.org/CodeSystem/data-absent-reason", "code": "unknown"}],
          "text": "údaj chybí"}  # = pi/backend/app/services/imports.py
SEV_NOUN = {"mild": "Lehký", "moderate": "Středně těžký", "severe": "Těžký"}
SEV_GEN = {"mild": "lehkého", "moderate": "středního", "severe": "těžkého"}
SMOKING = [("266919005", "Never smoked tobacco"), ("8517006", "Ex-smoker"), ("77176002", "Smoker")]
ALLERGENS = ["Penicilin", "Ibuprofen", "Náplast", "Jód", "Sulfonamidy", "Metamizol"]
ALCOHOL = ["alkohol příležitostně", "alkohol neguje", "pivo 1–2× týdně", "t. č. abstinuje"]
DRIVING = ["sk. B, do 5 tis. km/rok", "sk. B, cca 15 tis. km/rok", "neřídí"]
COMPLAINTS = ["Udává hlasité chrápání a pozorované zástavy dechu ve spánku.",
              "Ráno pociťuje únavu a bolesti hlavy.",
              "Přes den únava, sklon k usínání při pasivních činnostech (TV, čtení).",
              "V noci se budí na močení (2–3×).",
              "Spát chodí kolem 22. hodiny, usíná bez potíží.",
              "Po obědě krátce usne, 10–30 min.",
              "V noci se budí se suchem v ústech.",
              "Bolesti na hrudi, dušnost, kašel a febrilie neguje."]
HT_DRUGS = [("Tezeo", "80 mg", "C09CA07"), ("Zorem", "10 mg", "C08CA01"), ("Prestarium Neo", "5 mg", "C09AA04"),
            ("Betaloc ZOK", "50 mg", "C07AB02")]
EXTRA_DG = [("K21.9", "GERD", 0.30, ("Nolpaza", "20 mg", "A02BC02", "1-0-0")),
            ("E78.0", "Hypercholesterolemie", 0.20, ("Sortis", "20 mg", "C10AA05", "0-0-1")),
            ("E79.0", "Hyperurikémie", 0.10, ("Milurit", "100 mg", "M04AA01", "1-0-0"))]
MASKS = ["FF AirFit F20", "FF AirFit F40", "Nasální AirFit N20", "JOYCEone FF"]
ORL_NOSE = ["průchodnost nosu dobrá oboustranně", "mírná septální deviace vlevo, průchodnost dostatečná",
            "hypertrofie dolních skořep, průchodnost částečně omezená, doporučena nosní léčba"]
ORL_THROAT = ["tonzily atrofické, měkké patro prodloužené (Mallampati III)",
              "po tonzilektomii, uvula prodloužená, užší orofarynx (Mallampati II–III)",
              "sliznice klidná, kořen jazyka prominuje (Mallampati III)"]
PG_REPORT = "Závěrečná zpráva – hospitalizace k polygrafii"
THERAPY_ROWS = ["Apnoe/Hypopnoe (AHI)", "Apnoe (AI)", "Obstrukční (OSA)", "Centrální (CSA)", "Smíšená (MSA)",
                "Hypopnoe", "RERA", "Respirační porucha (RDI)"]


def hm(minutes: float) -> str:
    return f"{int(minutes // 60)} h {round(minutes % 60)} min"


def text_doc(pid: str, rid: str, when: datetime, kind: str, description: str, text: str) -> dict:
    """DocumentReference s textem/plain (base64); `kind` = type.text, `description` = název přílohy."""
    body = base64.b64encode(text.encode("utf-8")).decode()
    return {"resourceType": "DocumentReference", "id": rid, "meta": {"tag": [TAG]}, "status": "current",
            "docStatus": "final", "type": {"text": kind}, "subject": ref("Patient", pid), "date": iso(when),
            "description": description,
            "content": [{"attachment": {"contentType": "text/plain; charset=utf-8", "data": body,
                                        "title": description}}]}


def report_doc(pid: str, day: date, kind: str, text: str, seq: int = 1) -> dict:
    return text_doc(pid, f"{pid}-rep-{day.strftime('%Y%m%d')}-0{seq}-txt",
                    datetime.combine(day, datetime.min.time()).replace(hour=11), kind, kind, text)


def table_observations(pid: str, rid: str, when: str, key: str, title: str, columns: list[str],
                       rows: list[list]) -> list[dict]:
    """Řádky tabulky jako Observation `{rid}-{key}-{n}` (stejný tvar jako import z Noxu, services/imports.py)."""
    out = []
    for n, row in enumerate(rows, start=1):
        comps = [{"code": {"text": col}, "valueString": str(val)}
                 for col, val in zip(columns[1:], row[1:], strict=False) if val is not None]
        o = obs(f"{rid}-{key.replace('_', '-')}-{n}", pid, (CS, f"table-{key}", title), when, "procedure",
                **({"component": comps} if comps else {"dataAbsentReason": ABSENT}))
        o["code"]["text"] = f"{title}: {row[0]}"
        out.append(o)
    return out


def vitals(pid: str, when: datetime, sys_: int, dia: int, hr: int) -> list[dict]:
    """Krevní tlak (panel) a tepová frekvence, tvar jako fhir/resources.py body_vitals_resources."""
    ts, at = when.strftime("%Y%m%d%H%M%S"), iso(when)
    bp = (LOINC, "85354-9", "Blood pressure panel with all children optional")

    def comp(code: str, display: str, value: int) -> dict:
        return {"code": {"coding": [{"system": LOINC, "code": code, "display": display}]},
                "valueQuantity": qty(value, "mm[Hg]")}

    return [obs(f"{pid}-bp-{ts}", pid, bp, at, "vital-signs",
                component=[comp("8480-6", "Systolic blood pressure", sys_),
                           comp("8462-4", "Diastolic blood pressure", dia)]),
            obs(f"{pid}-hr-{ts}", pid, (LOINC, "8867-4", "Heart rate"), at, "vital-signs",
                valueQuantity=qty(hr, "/min"))]


def body_vitals(pid: str, when: datetime, height: float, waist: float, hip: float, sys_: int, dia: int,
                hr: int) -> list[dict]:
    """Obvod pasu a boků, poměry pas/boky a pas/výška (derivedFrom na měření) + tlak a tep; výšku (`{pid}-height-{ts}`)
    zakládá anthropometry() se stejným časem."""
    ts, at = when.strftime("%Y%m%d%H%M%S"), iso(when)

    def link(kind: str) -> dict:
        return ref("Observation", f"{pid}-{kind}-{ts}")

    return [obs(f"{pid}-waist-{ts}", pid, m("waist-circ", "Obvod pasu"), at, "exam", valueQuantity=qty(waist, "cm")),
            obs(f"{pid}-hip-{ts}", pid, m("hip-circ", "Obvod boků"), at, "exam", valueQuantity=qty(hip, "cm")),
            obs(f"{pid}-whr-{ts}", pid, m("waist-hip-ratio", "Poměr pas/boky"), at, "exam",
                valueQuantity=qty(round(waist / hip, 2), "{ratio}"), derivedFrom=[link("waist"), link("hip")]),
            obs(f"{pid}-whtr-{ts}", pid, m("waist-height-ratio", "Poměr pas/výška"), at, "exam",
                valueQuantity=qty(round(waist / height, 2), "{ratio}"), derivedFrom=[link("waist"), link("height")]),
            *vitals(pid, when, sys_, dia, hr)]


def waist_hip(rr: random.Random, sex: str, bmi: float) -> tuple[int, int]:
    """Obvod pasu a boků podle pohlaví a BMI (pas roste s BMI, poměr pas/boky ~0,9–1,05)."""
    base = rr.uniform(95, 125) if sex == "male" else rr.uniform(85, 115)
    waist = round(min(145, max(70, base + (bmi - 31) * 1.5)))
    whr = rr.uniform(0.92, 1.05) if sex == "male" else rr.uniform(0.82, 0.95)
    return waist, round(waist / whr)


def smoking_obs(pid: str, when: datetime, idx: int) -> dict:
    code, display = SMOKING[idx]
    return obs(f"{pid}-smoking-{when.strftime('%Y%m%d%H%M%S')}", pid, (LOINC, "72166-2", "Tobacco smoking status"),
               iso(when), "social-history",
               valueCodeableConcept={"coding": [{"system": SNOMED, "code": code, "display": display}],
                                     "text": display})


def allergy(pid: str, n: int, text: str) -> dict:
    cs = "http://terminology.hl7.org/CodeSystem"
    return {"resourceType": "AllergyIntolerance", "id": f"{pid}-allergy-{n}", "meta": {"tag": [TAG]},
            "clinicalStatus": {"coding": [{"system": f"{cs}/allergyintolerance-clinical", "code": "active"}]},
            "verificationStatus": {"coding": [{"system": f"{cs}/allergyintolerance-verification",
                                               "code": "confirmed"}]},
            "code": {"text": text}, "patient": ref("Patient", pid)}


def medication(pid: str, n: int, name: str, strength: str, atc: str | None, dosage: str) -> dict:
    concept = {"text": f"{name} {strength}"}
    if atc:
        concept["coding"] = [{"system": ATC, "code": atc}]
    return {"resourceType": "MedicationStatement", "id": f"{pid}-med-{n}", "meta": {"tag": [TAG]}, "status": "active",
            "subject": ref("Patient", pid), "medicationCodeableConcept": concept, "dosage": [{"text": dosage}]}


def comorbid_meds(rr: random.Random, pid: str, n: int, dg_day: date,
                  codes: set[str]) -> tuple[list[dict], list[tuple], int]:
    """Doplní komorbidity (nové Condition navazují číslováním) a medikaci podle diagnóz (docs/05 §5)."""
    conds, meds = [], []
    if "I10" in codes:
        meds += [(*d, "1-0-0") for d in rr.sample(HT_DRUGS, rr.choice([1, 2]))]
    if "E11" in codes:
        meds.append(rr.choice([("Glucophage", "1000 mg", "A10BA02", "1-0-1"),
                               ("Jardiance", "10 mg", "A10BK03", "1-0-0")]))
    if "I48" in codes:
        meds.append(("Eliquis", "5 mg", "B01AF02", "1-0-1"))
        if not any(x[0] == "Betaloc ZOK" for x in meds):
            meds.append((*HT_DRUGS[3], "1-0-0"))
    for icd, text, prev, drug in EXTRA_DG:
        if rr.random() < prev and icd not in codes:
            n += 1
            conds.append(condition(pid, n, icd, text, dg_day - timedelta(days=rr.randint(200, 3000))))
            meds.append(drug)
    return conds, meds, n


def baseline(rr: random.Random, pid: str, sex: str, when0: datetime, codes: set[str],
             meds: list[tuple]) -> tuple[list[dict], dict]:
    """Vitály při příjmu k PG, kouření, alergie, medikace a podklady pro anamnézu (řízení, alkohol, obtíže, EKG)."""
    i10 = "I10" in codes
    sys_ = round(rr.uniform(115, 160)) + (round(rr.uniform(8, 20)) if i10 else 0)
    dia = round(rr.uniform(65, 90)) + (5 if i10 else 0)
    hr = round(rr.uniform(55, 90))
    smoke = rr.choices(range(3), weights=[50, 30, 20])[0]
    smoke_text = ["nekuřák", f"bývalý kuřák (přestal před {rr.randint(2, 20)} lety)",
                  f"kuřák ({rr.randint(5, 20)} cig./den)"][smoke]
    alcohol = rr.choice(ALCOHOL)
    allergies = rr.sample(ALLERGENS, rr.choice([1, 2])) if rr.random() < 0.25 else []
    driving = "sk. C+E, profesionální řidič" if sex == "male" and rr.random() < 0.08 else rr.choice(DRIVING)
    complaints = " ".join(rr.sample(COMPLAINTS, rr.choice([2, 3])))
    res = [*vitals(pid, when0, sys_, dia, hr), smoking_obs(pid, when0, smoke)]
    res += [allergy(pid, i, a) for i, a in enumerate(allergies, start=1)]
    res += [medication(pid, i, *med) for i, med in enumerate(meds, start=1)]
    ekg = (f"AS ireg., FS, TF {hr}/min, osa intermed., QRS 90 ms, ST bez denivelací. Závěr: fibrilace síní, "
           "kontrolovaná odpověď komor." if "I48" in codes else
           f"AS reg., SR, TF {hr}/min, osa intermed., PQ 160 ms, QRS 80 ms, ST bez denivelací. "
           "Závěr: fyziologická křivka.")
    ctx = {"sys": sys_, "dia": dia, "hr": hr, "abusus": f"kouření: {smoke_text}; {alcohol}",
           "allergies": ", ".join(allergies) or "neguje", "driving": driving, "subj": complaints, "ekg": ekg,
           "fa": ", ".join(f"{n_} {s_} {d_}" for n_, s_, _, d_ in meds) or "bez pravidelné medikace"}
    return res, ctx


def orl_doc(rr: random.Random, pid: str, day: date) -> dict:
    text = (f"ORL vyšetření – indikace léčby PAP. Nos: {rr.choice(ORL_NOSE)}. Nosohltan a orofarynx: "
            f"{rr.choice(ORL_THROAT)}. Hypofarynx a hrtan bez patologického nálezu. "
            "Závěr: bez kontraindikace léčby PAP z ORL hlediska.")
    return text_doc(pid, f"{pid}-orl-{day.strftime('%Y%m%d')}", datetime.combine(day, datetime.min.time())
                    .replace(hour=10), "ORL vyšetření", "ORL vyšetření – indikace léčby PAP", text)


def pg_conclusion(severity: str, si: float, ess: int, neck: float) -> str:
    parts = [f"{SEV_NOUN[severity]} stupeň obstrukční spánkové apnoe"]
    if si > 15:
        parts.append("ronchopatie")
    return ", ".join(parts + [f"ESS {ess} b.", f"obvod krku {neck:g} cm"]) + "."


def pg_params(rr: random.Random, ahi: float, odi: float, t90: float, spo2_mean: float, spo2_min: float) -> dict:
    """Rozpad stávajícího AHI na apnoe/hypopnoe, počty, polohu a tabulku saturace (jako Nox T3 report z PDF 02)."""
    dur_min = round(rr.uniform(6.5, 8.6) * 60)
    dur = dur_min / 60
    hyp = round(ahi * rr.uniform(0.35, 0.6), 1)
    apnea = round(ahi - hyp, 1)
    ca, ma = round(apnea * rr.uniform(0, 0.06), 1), round(apnea * rr.uniform(0, 0.05), 1)
    oa = round(apnea - ca - ma, 1)
    supine = lateral = None
    if rr.random() < 0.7:  # zbylých ~30 % bez poloh (jako S001)
        lateral = round(ahi * rr.uniform(0.3, 0.8), 1)
        fs = rr.uniform(0.25, 0.55)
        supine = round((ahi - (1 - fs) * lateral) / fs, 1)

    def pos(idx: float) -> list:
        return [None, None] if supine is None else [round(idx * supine / ahi, 1), round(idx * lateral / ahi, 1)]

    cnt = {k: round(v * dur) for k, v in (("oa", oa), ("ma", ma), ("ca", ca), ("hyp", hyp))}
    n_ap = cnt["oa"] + cnt["ma"] + cnt["ca"]  # počet apnoí = součet podtypů
    resp = [["Apnoe a hypopnoe (AH)", ahi, *pos(ahi), n_ap + cnt["hyp"]], ["Apnoe", apnea, *pos(apnea), n_ap],
            ["Obstrukční (OA)", oa, *pos(oa), cnt["oa"]], ["Smíšená (MA)", ma, *pos(ma), cnt["ma"]],
            ["Centrální (CA)", ca, *pos(ca), cnt["ca"]], ["Hypopnoe", hyp, *pos(hyp), cnt["hyp"]],
            ["Hypoventilace", 0.0, *([None, None] if supine is None else [0.0, 0.0]), 0],
            ["Dechová frekvence /min", round(rr.uniform(13, 18), 1), None, None, None]]
    t88 = round(t90 * rr.uniform(0.4, 0.7), 1)
    tf = round(rr.uniform(55, 78), 1)
    spo2 = [["ODI /h", odi], ["SpO2 průměr %", spo2_mean], ["SpO2 min %", spo2_min], ["SpO2 < 90 % (% času)", t90],
            ["SpO2 < 90 % (min)", round(t90 * dur * 60 / 100, 1)], ["SpO2 ≤ 88 % (% času)", t88],
            ["SpO2 < 85 % (% času)", round(t88 * rr.uniform(0.2, 0.5), 1)], ["TF průměr /min", tf],
            ["TF min /min", round(tf - rr.uniform(8, 15), 1)], ["TF max /min", round(tf + rr.uniform(15, 35), 1)]]
    return {"dur_min": dur_min, "resp": resp, "spo2": spo2, "supine": supine, "lateral": lateral,
            "metrics": {"oa-index": (oa, "/h"), "ma-index": (ma, "/h"), "ca-index": (ca, "/h"),
                        "hypopnea-index": (hyp, "/h")}}


def pg_params_s001(dg: dict) -> dict:
    """Stejný tvar jako pg_params, ale 1:1 z přepisu PDF (sloupce Na zádech / Na boku jsou ve zdroji prázdné)."""
    ev, s = dg["respiracni_udalosti"], dg["spo2_tf"]
    idx = {r["udalost"]: r["index_celkem_h"] for r in ev["radky"]}
    resp = [[r["udalost"], r["index_celkem_h"], None, None, r["pocet"]] for r in ev["radky"]]
    resp.append(["Dechová frekvence /min", ev["dechova_frekvence_min"], None, None, None])
    spo2 = [["ODI /h", s["odi_h"]], ["SpO2 průměr %", s["spo2_prumer_pct"]], ["SpO2 min %", s["spo2_min_pct"]],
            ["SpO2 < 90 % (% času)", s["spo2_pod_90_pct"]], ["SpO2 < 90 % (min)", s["spo2_pod_90_min"]],
            ["SpO2 ≤ 88 % (% času)", s["spo2_do_88_pct"]], ["SpO2 < 85 % (% času)", s["spo2_pod_85_pct"]],
            ["TF průměr /min", s["tf_prumer"]], ["TF min /min", s["tf_min"]], ["TF max /min", s["tf_max"]]]
    h, mi = re.match(r"(\d+) h (\d+) min", dg["doba_analyzy"]).groups()
    return {"dur_min": int(h) * 60 + int(mi), "resp": resp, "spo2": spo2, "supine": None, "lateral": None,
            "metrics": {"oa-index": (idx["Obstrukční (OA)"], "/h"), "ca-index": (idx["Centrální (CA)"], "/h"),
                        "hypopnea-index": (idx["Hypopnoe"], "/h"), "ma-index": (idx["Smíšená (MA)"], "/h")}}


def pg_tables(p: dict) -> list[tuple]:
    return [("respiracni_udalosti", "Přehled respiračních událostí",
             ["Událost", "Celkem /h", "Na zádech", "Na boku", "Počet"], p["resp"]),
            ("spo2", "Saturace a tepová frekvence", ["Parametr", "Hodnota"], p["spo2"])]


def psg_params(rr: random.Random, ahi: float, tst: float) -> dict:
    """Architektura spánku (součet stadií = TST) a respirační události na terapii (REM ≥ NREM) k titraci."""
    lat, waso = round(rr.uniform(5, 35), 1), round(rr.uniform(20, 90), 1)
    trt = round(tst + lat + waso, 1)
    eff = round(tst / trt * 100, 1)
    rem_lat = round(rr.uniform(70, 160), 1)
    n1, n3 = round(tst * rr.uniform(5, 15) / 100, 1), round(tst * rr.uniform(8, 20) / 100, 1)
    rem = round(tst * rr.uniform(15, 24) / 100, 1)
    stages = [("NREM1", n1), ("NREM2", round(tst - n1 - n3 - rem, 1)), ("NREM3", n3), ("REM", rem)]
    wr, ratio = rem / tst, rr.uniform(1, 2)
    nrem_v = ahi / ((1 - wr) + wr * ratio)  # TST = vážený průměr NREM a REM
    f_ai, f_osa, f_csa, f_rera = rr.uniform(0.2, 0.5), rr.uniform(0.85, 0.95), rr.uniform(0, 0.05), rr.uniform(0, 0.3)

    def col(v: float) -> list[float]:  # vše lineární ve v → REM ≥ NREM
        ai = v * f_ai
        return [round(v, 1), round(ai, 1), round(ai * f_osa, 1), round(ai * f_csa, 1),
                round(ai * (1 - f_osa - f_csa), 1), round(v - ai, 1), round(v * f_rera, 1), round(v * (1 + f_rera), 1)]

    cols = [col(ahi), col(nrem_v), col(nrem_v * ratio)]
    return {"trt": trt, "eff": eff, "lat": lat, "rem_lat": rem_lat, "waso": waso,
            "stages": [[s, mn, round(mn / tst * 100, 1)] for s, mn in stages],
            "therapy": [[lab, *(c[i] for c in cols)] for i, lab in enumerate(THERAPY_ROWS)],
            "metrics": {"trt": (trt, "min"), "sleep-efficiency": (eff, "%"), "sleep-latency": (lat, "min"),
                        "rem-latency": (rem_lat, "min"), "waso": (waso, "min"),
                        "odi": (round(rr.uniform(0, ahi * 0.8), 1), "/h"), "t90": (round(rr.uniform(0, 2), 1), "%"),
                        "spo2-mean": (round(rr.uniform(92, 96), 1), "%")}}


def psg_params_s001(tit: dict) -> dict:
    a = tit["architektura_spanku"]
    return {"trt": a["trt_min"], "eff": a["efektivita_pct"], "lat": a["spankova_latence_min"],
            "rem_lat": a["rem_latence_min"], "waso": a["waso_min"],
            "stages": [[s["stadium"], s["min"], s["tst_pct"]] for s in a["stadia"]],  # přesně jak ve zdroji
            "therapy": [[r["udalost"], r["tst"], r["nrem"], r["rem"]]
                        for r in tit["respiracni_na_terapii"]["radky_tst_nrem_rem"]],
            "metrics": {"trt": (a["trt_min"], "min"), "sleep-efficiency": (a["efektivita_pct"], "%"),
                        "sleep-latency": (a["spankova_latence_min"], "min"),
                        "rem-latency": (a["rem_latence_min"], "min"), "waso": (a["waso_min"], "min")}}


def psg_tables(p: dict) -> list[tuple]:
    return [("architektura_spanku", "Architektura spánku", ["Stadium", "min", "% TST"], p["stages"]),
            ("respirace_na_terapii", "Respirační události na terapii", ["Událost", "TST", "NREM", "REM"], p["therapy"])]


def pg_course(sex: str, p: dict, ahi: float, odi: float, t90: float, spo2_mean: float, spo2_min: float,
              si: float) -> str:
    who, adm = ("Pacientka", "byla přijata") if sex == "female" else ("Pacient", "byl přijat")
    return (f"{who} {adm} k limitované celonoční polygrafii (PG, Nox T3), doba analýzy {hm(p['dur_min'])}. "
            f"AHI {ahi}/h, ODI {odi}/h, T90 {t90} %, průměrná SpO2 {spo2_mean} %, minimální SpO2 {spo2_min} %, "
            f"SI {si} %. Kompletní tabulky v příloze (Nox T3 report).")


def pg_report_text(stay: str, c: dict) -> str:
    """Závěrečná zpráva z hospitalizace k PG (sekce jako v PDF 02). Bez jmen osob, RČ a adresy."""
    return "\n".join([
        PG_REPORT, f"Spánkové centrum. Hospitalizace {stay}.", "",
        "Diagnózy:", *c["dg"], "", "Průběh hospitalizace:", c["course"], "", "Terapie:", c["therapy"], "",
        "Doporučení:", c["rec"], "", "Anamnéza:", f"FA: {c['fa']}", f"Alergie: {c['allergies']}",
        f"Abúzus: {c['abusus']}", f"Řízení motorového vozidla: {c['driving']}", "",
        "Nynější onemocnění:", c["subj"], "", "Objektivně:", c["obj"], f"ESS: {c['ess']} b.", f"EKG: {c['ekg']}", "",
        "Ošetřující lékař, Spánkové centrum"])


def titration_report_text(stay: str, c: dict) -> str:
    """Závěrečná zpráva z titrace PAP (PSG)."""
    return "\n".join([
        "Závěrečná zpráva – titrace PAP", f"Spánkové centrum. Hospitalizace {stay}.", "",
        "Diagnóza:", *c["dg"], "", "Průběh titrace (polysomnografie):", c["course"], c["arch"], "",
        "Maska a zvlhčovač:", c["mask"], "", "Přístroj k výdeji:", c["device"], "", "Doporučení:", c["rec"], "",
        "Ošetřující lékař, Spánkové centrum"])


def arch_text(tst: float, p: dict) -> str:
    stages = ", ".join(f"{s} {mn} min ({pc} %)" for s, mn, pc in p["stages"])
    return (f"TST {hm(tst)}, TRT {hm(p['trt'])}, spánková latence {p['lat']} min, REM latence {p['rem_lat']} min, "
            f"efektivita spánku {p['eff']} %, WASO {p['waso']} min. Stadia: {stages}.")


def cz_day(d: date) -> str:
    return f"{d.day}. {d.month}. {d.year}"


def pg_dg_lines(res: list[dict], ahi: float, odi: float, t90: float, ess: int, si: float, sev_gen: str) -> list[str]:
    """DG pro zprávu z PG: OSA s hodnotami, ronchopatie (SI > 15 %) a ostatní diagnózy z Condition s ICD."""
    out = [(f"G47.3 Syndrom obstrukční spánkové apnoe {sev_gen} stupně (AHI {ahi}/h, "
            f"ODI {odi}/h, T90 {t90} %, ESS {ess})")]
    if si > 15:
        out.append(f"R06.5 Ronchopatie (SI {si} %)")
    out += [f"{c['code']['coding'][0]['code']} {c['code']['text']}" for c in res
            if c["resourceType"] == "Condition" and c["code"]["coding"][0]["code"] != "G47.3"]
    return out


def pg_recommendation(severity: str) -> str:
    if severity == "mild":
        return ("Lehký stupeň OSA: režimová opatření (hygiena spánku, redukce hmotnosti, vyhýbat se spánku na zádech), "
                "kontrola ve spánkové ambulanci za 3 měsíce, zvážit ORL vyšetření. PAP dle klinického stavu a ESS.")
    return ("Indikována léčba PAP. K nastavení terapie (titrace) příjem do spánkového centra. Přinést výsledek ORL "
            "vyšetření s indikací léčby PAP. Režimová opatření (hygiena spánku, redukce hmotnosti).")


def titration_recommendation(supine: float | None, lateral: float | None) -> str:
    position = ("Vyhýbat se spánku na zádech (výrazně vyšší AHI v supinaci), zvážit kombinaci s poziční terapií."
                if supine and lateral and supine >= 2 * lateral else
                "Režimová opatření (hygiena spánku, redukce hmotnosti).")
    return ("Kontrola u ošetřujícího lékaře do týdne. Dispenzarizace. Žádost o schválení výdeje přístroje pojišťovnou. "
            f"Léčba PAP je trvalá, min. 4 h denně. {position}")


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
    sev_cs = SEV_GEN[severity]
    rr = random.Random(f"{pid}-reports")  # nová data (docs/05 §5, #80) mimo hlavní RNG: původní hodnoty zůstanou
    ahi1, odi1, t90_1 = round(ahi, 1), round(odi, 1), round(t90, 1)
    spo2_mean, spo2_min, si = round(rng.uniform(88, 95), 1), round(rng.uniform(62, 86)), round(rng.uniform(2, 40), 1)
    pg = pg_params(rr, ahi1, odi1, t90_1, spo2_mean, spo2_min)
    res += diagnostic(pid, "pg", dg_day, {"ahi": (ahi1, "/h"), "odi": (odi1, "/h"), "t90": (t90_1, "%"),
                                          "spo2-mean": (spo2_mean, "%"), "spo2-min": (spo2_min, "%"),
                                          "si": (si, "%"), **pg["metrics"]},
                      pg_conclusion(severity, si, ess0, round(neck, 1)), pg_tables(pg))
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
    extra, meds, n = comorbid_meds(rr, pid, n, dg_day, {c["code"]["coding"][0]["code"] for c in res
                                                        if c["resourceType"] == "Condition"})
    res += extra
    codes = {c["code"]["coding"][0]["code"] for c in res if c["resourceType"] == "Condition"}
    base, ctx = baseline(rr, pid, sex, when0, codes, meds)
    res += base
    w1, h1, neck1 = round(weight, 1), round(height, 1), round(neck, 1)
    res.append(report_doc(pid, dg_day + timedelta(days=1), PG_REPORT, pg_report_text(
        f"{cz_day(dg_day - timedelta(days=1))}–{cz_day(dg_day + timedelta(days=1))}", {
            "dg": pg_dg_lines(res, ahi1, odi1, t90_1, ess0, si, sev_cs),
            "course": pg_course(sex, pg, ahi1, odi1, t90_1, spo2_mean, spo2_min, si),
            "therapy": "Bez zahájení specifické léčby, medikace dle FA beze změny.", "rec": pg_recommendation(severity),
            "obj": f"Hmotnost {w1} kg, výška {h1} cm, BMI {round(w1 / (h1 / 100) ** 2, 1)} kg/m2, "
                   f"TK {ctx['sys']}/{ctx['dia']} mmHg, TF {ctx['hr']}/min, obvod krku {neck1} cm.",
            "ess": ess0, **{k: ctx[k] for k in ("fa", "allergies", "abusus", "driving", "subj", "ekg")}})))
    meta = {"id": pid, "sex": sex, "age": age, "severity": severity, "ahi": round(ahi, 1), "story": story}
    if story == "none":
        if rr.random() < 0.40:  # ORL ve 40 % u nepřipojených na PAP
            res.append(orl_doc(rr, pid, dg_day + timedelta(days=rr.randint(2, 40))))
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
    pmax = pmin + rng.choice([4, 5, 6, 7])
    model, maker = ("AirSense 10 AutoSet", "ResMed") if resmed else ("prisma SMART max", "Löwenstein")
    mask = f"{rr.choice(MASKS)}, vel. {rr.choice('SML')}"
    res += device(pid, model, maker, "APAP", pmin, pmax, issued, mask=mask)
    psg_ahi, psg_tst = round(rng.uniform(0.1, 4), 1), round(rng.uniform(300, 420))
    tp = psg_params(rr, psg_ahi, psg_tst)
    psg_day = issued - timedelta(days=2)
    pr = f"{pmin:g}–{round(pmax, 1):g} cm H2O"
    res += diagnostic(pid, "psg", psg_day, {"ahi": (psg_ahi, "/h"), "tst": (psg_tst, "min"), **tp["metrics"]},
                      f"Titrace s výborným efektem v režimu AutoCPAP {pr}, reziduální AHI {psg_ahi}/h.", psg_tables(tp))
    res.append(encounter(pid, datetime.combine(psg_day, datetime.min.time()).replace(hour=19),
                         "titrace PAP (PSG)", inpatient=True))
    # antropometrie a vitály při titraci (čas příjmu + 5 min), váha ±2 kg oproti PG
    wt = datetime.combine(psg_day, datetime.min.time()).replace(hour=19, minute=5)
    w2 = round(w1 + rr.uniform(-2, 2), 1)
    waist, hip = waist_hip(rr, sex, round(w2 / (h1 / 100) ** 2, 1))
    res += anthropometry(pid, wt, h1, w2, neck1)
    res += body_vitals(pid, wt, h1, waist, hip, round(rr.uniform(115, 160)) + (10 if "I10" in codes else 0),
                       round(rr.uniform(65, 90)), round(rr.uniform(55, 90)))
    humid = rr.random() < 0.55
    # stav, který vznikl v posledních dnech (declining, missing) → zpráva z kontroly je ze včerejška
    control_day = TODAY - timedelta(days=1 if story in ("declining", "missing") else 3 + idx % 20)
    res.append(report_doc(pid, issued - timedelta(days=1), "Závěrečná zpráva – titrace PAP", titration_report_text(
        f"{cz_day(psg_day)}–{cz_day(issued - timedelta(days=1))}", {
            "dg": [f"G47.3 Syndrom obstrukční spánkové apnoe {sev_cs} stupně – titrace PAP",
                   f"Nastavení: AutoCPAP {pr}, reziduální AHI {psg_ahi}/h."],
            "course": "Start v režimu CPAP 4 cm H2O, režim s efektem, dochází k vymizení dechových událostí "
                      f"a chrápání. V průběhu měření nastaven AutoCPAP {pr}. Reziduální AHI {psg_ahi}/h, "
                      f"ODI {tp['metrics']['odi'][0]}/h, T90 {tp['metrics']['t90'][0]} %.",
            "arch": arch_text(psg_tst, tp),
            "mask": f"{mask}; zvlhčovač {'nutný – vysychání sliznic HCD' if humid else 'není nutný'}.",
            "device": f"{maker} {model}, včetně příslušenství a masky.",
            "rec": titration_recommendation(pg["supine"], pg["lateral"])}),
        seq=2 if issued - timedelta(days=1) == control_day else 1))
    if rr.random() < 0.85:  # ORL u 85 % pacientů s PAP, mezi PG a titrací
        lo = dg_day + timedelta(days=2)
        res.append(orl_doc(rr, pid, lo + timedelta(days=rr.randint(0, (issued - timedelta(days=4) - lo).days))))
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
    res.append(control_note(pid, story, nights, control_day))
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
    pgp = pg_params_s001(dg)
    res += vitals(pid, datetime(2026, 10, 29, 9, 35), dg["vitalni"]["tk_sys"], dg["vitalni"]["tk_dia"],
                  dg["vitalni"]["tep"])
    res += diagnostic(pid, "pg", pg_day, {
        "ahi": (dg["prehled"]["ahi"], "/h"), "odi": (dg["prehled"]["odi"], "/h"), "t90": (s["spo2_pod_90_pct"], "%"),
        "si": (dg["prehled"]["si_pct"], "%"), "spo2-mean": (s["spo2_prumer_pct"], "%"),
        "spo2-min": (s["spo2_min_pct"], "%"), **pgp["metrics"]}, dg["zaver"], pg_tables(pgp))
    for i, d in enumerate(src["diagnozy"], start=1):
        if d["mkn10"]:
            res.append(condition(pid, i, d["mkn10"], d["text"], pg_day, d.get("detail")))
    psgp = psg_params_s001(tit)
    res += diagnostic(pid, "psg", psg_day, {"ahi": (tit["respiracni_na_terapii"]["ahi"], "/h"),
                                            "odi": (tit["respiracni_na_terapii"]["odi"], "/h"),
                                            "tst": (353, "min"), **psgp["metrics"]}, tit["vysledek"], psg_tables(psgp))
    mask = "FF AirFit F40, vel. SW"
    res += device(pid, "prisma SMART max", "Löwenstein", "APAP", 5, 11, issued, mask=mask)
    res += nights_for(pid, "good", issued, TODAY - timedelta(days=1), rng, 7.5)
    for i, med in enumerate(src["medikace"], start=1):
        concept = {"text": f"{med['nazev']} {med['sila']}"}
        if med["atc"]:  # FHIR nedovolí prázdné coding: [] (bez ATC jen text)
            concept["coding"] = [{"system": "http://www.whocc.no/atc", "code": med["atc"]}]
        res.append({"resourceType": "MedicationStatement", "id": f"{pid}-med-{i}", "meta": {"tag": [TAG]},
                    "status": "active", "subject": ref("Patient", pid), "medicationCodeableConcept": concept,
                    "dosage": [{"text": med["davkovani"]}]})
    # anamnéza a vitály z PDF 02 (#80); ORL vyšetření zdroj neuvádí → záměrně chybí (demo kontroly úplnosti žádosti)
    p = src["pacient"]
    res += [allergy(pid, i, a_) for i, a_ in enumerate(p["alergie"], start=1)]
    res.append(smoking_obs(pid, datetime(2026, 10, 29, 9, 35), 2))  # 3 cig./den = kuřačka
    wt, ta = datetime(2026, 11, 10, 19, 5), tit["antropometrie"]
    res += anthropometry(pid, wt, ta["vyska_cm"], ta["vaha_kg"], ta["obvod_krku_cm"])
    res += body_vitals(pid, wt, ta["vyska_cm"], ta["obvod_pasu_cm"], ta["obvod_boku_cm"], tit["vitalni"]["tk_sys"],
                       tit["vitalni"]["tk_dia"], tit["vitalni"]["tep"])
    fa = ", ".join(f"{x['nazev']} {x['sila']} {x['davkovani']}" for x in src["medikace"])
    pa = dg["antropometrie"]
    pg_dg = [f"{d['mkn10']} {d['text']}" + (f" ({d['detail']})" if d.get("detail") else "") if d["mkn10"] else d["text"]
             for d in src["diagnozy"]]
    res.append(report_doc(pid, pg_day + timedelta(days=1), PG_REPORT,
                          pg_report_text("29. 10. 2026–31. 10. 2026", {
                              "dg": pg_dg, "fa": fa, "allergies": ", ".join(p["alergie"]),
                              "abusus": f"kouření: {p['abusus']['koureni']}; alkohol: {p['abusus']['alkohol']}",
                              "driving": p["rizeni_vozidla"], "subj": src["anamneza_subj"],
                              "course": pg_course("female", pgp, dg["prehled"]["ahi"], dg["prehled"]["odi"],
                                                  s["spo2_pod_90_pct"], s["spo2_prumer_pct"], s["spo2_min_pct"],
                                                  dg["prehled"]["si_pct"]),
                              "therapy": "Bez zahájení specifické léčby, medikace dle FA beze změny.",
                              "rec": dg["doporuceni"].replace(" K nastavení terapie příjem 5. 1. 2027 ve 13:00 do "
                                                              "spánkového centra.",
                                                              " K nastavení terapie příjem do spánkového centra."),
                              "obj": f"Hmotnost {pa['vaha_kg']} kg, výška {pa['vyska_cm']} cm, BMI {pa['bmi']} kg/m2, "
                                     f"TK {dg['vitalni']['tk_sys']}/{dg['vitalni']['tk_dia']} mmHg, "
                                     f"TF {dg['vitalni']['tep']}/min, obvod krku {pa['obvod_krku_cm']} cm.",
                              "ess": dg["ess"], "ekg": dg["ekg"]})))
    res.append(report_doc(pid, issued - timedelta(days=1), "Závěrečná zpráva – titrace PAP", titration_report_text(
        "9. 11. 2026–11. 11. 2026", {
            "dg": [f"G47.3 {src['diagnozy'][0]['text']} – titrace PAP", f"Výsledek: {tit['vysledek']}"],
            "course": tit["prubeh_titrace"], "arch": arch_text(353, psgp),
            "mask": f"{tit['maska']}; zvlhčovač {tit['zvlhcovac']}.", "device": f"{tit['pristroj_k_vydeji']}.",
            "rec": tit["doporuceni"]})))
    res += [encounter(pid, datetime(2026, 10, 29, 9, 30), "vstupní vyšetření"),
            encounter(pid, datetime(2026, 11, 10, 19, 0), "titrace PAP (PSG)", inpatient=True),
            appointment(pid, next_control(pid, issued), "1. kontrola PAP terapie")]
    return pid, res, {"id": pid, "sex": "female", "age": 72, "severity": "severe", "ahi": 38.8, "story": "S001 podklad"}


def s002_history(rr: random.Random, pid: str, issued: date, mask: str) -> list[dict]:
    """Diagnostika a titrace před 4 lety (PG 1. 9. 2022 = začátek G47.3, PSG 14. 11. 2022, výdej 16. 11. 2022):
    v PDF 03 nejsou, hodnoty jsou vymyšlené a nesmí jít proti kontrole PAP (CPAP 7 cm H2O, rAHI ~1)."""
    sex, severity, ess = "male", "severe", 13
    pg_day, psg_day = date(2022, 9, 1), date(2022, 11, 14)
    when0 = datetime(2022, 8, 31, 9, 40)
    height, weight, neck = 182.0, 122.0, 44.0
    ahi, odi, t90, spo2_mean, spo2_min, si = 41.2, 37.5, 19.6, 90.4, 72, 26.1
    pg = pg_params(rr, ahi, odi, t90, spo2_mean, spo2_min)
    res = ess_resources(pid, when0, ess, random.Random(10))
    res += anthropometry(pid, when0, height, weight, neck)
    res.append(encounter(pid, when0, "vstupní vyšetření"))
    res += diagnostic(pid, "pg", pg_day, {"ahi": (ahi, "/h"), "odi": (odi, "/h"), "t90": (t90, "%"),
                                          "spo2-mean": (spo2_mean, "%"), "spo2-min": (spo2_min, "%"), "si": (si, "%"),
                                          **pg["metrics"]}, pg_conclusion(severity, si, ess, neck), pg_tables(pg))
    res.append(condition(pid, 2, "I10", "Arteriální hypertenze", date(2018, 3, 1)))
    extra, meds, _ = comorbid_meds(rr, pid, 2, pg_day, {"G47.3", "I10"})
    res += extra
    base, ctx = baseline(rr, pid, sex, when0, {"G47.3", "I10"}, meds)
    res += base
    res.append(report_doc(pid, pg_day + timedelta(days=1), PG_REPORT, pg_report_text(
        f"{cz_day(pg_day - timedelta(days=1))}–{cz_day(pg_day + timedelta(days=1))}", {
            "dg": pg_dg_lines(res, ahi, odi, t90, ess, si, SEV_GEN[severity]),
            "course": pg_course(sex, pg, ahi, odi, t90, spo2_mean, spo2_min, si),
            "therapy": "Bez zahájení specifické léčby, medikace dle FA beze změny.", "rec": pg_recommendation(severity),
            "obj": f"Hmotnost {weight:g} kg, výška {height:g} cm, BMI {round(weight / (height / 100) ** 2, 1)} kg/m2, "
                   f"TK {ctx['sys']}/{ctx['dia']} mmHg, TF {ctx['hr']}/min, obvod krku {neck:g} cm.",
            "ess": ess, **{k: ctx[k] for k in ("fa", "allergies", "abusus", "driving", "subj", "ekg")}})))
    # titrace: CPAP 7 cm H2O jako na kontrole 2026, reziduální AHI v řádu desetin
    psg_ahi, tst = 0.8, 361
    tp = psg_params(rr, psg_ahi, tst)
    res += diagnostic(pid, "psg", psg_day, {"ahi": (psg_ahi, "/h"), "tst": (tst, "min"), **tp["metrics"]},
                      f"Titrace s výborným efektem v režimu CPAP 7 cm H2O, reziduální AHI {psg_ahi}/h.", psg_tables(tp))
    res.append(encounter(pid, datetime.combine(psg_day, datetime.min.time()).replace(hour=19), "titrace PAP (PSG)",
                         inpatient=True))
    wt = datetime.combine(psg_day, datetime.min.time()).replace(hour=19, minute=5)
    w2 = round(weight + rr.uniform(-2, 2), 1)
    waist, hip = waist_hip(rr, sex, round(w2 / (height / 100) ** 2, 1))
    res += anthropometry(pid, wt, height, w2, neck)
    res += body_vitals(pid, wt, height, waist, hip, round(rr.uniform(120, 165)), round(rr.uniform(70, 95)),
                       round(rr.uniform(55, 90)))
    res.append(report_doc(pid, issued - timedelta(days=1), "Závěrečná zpráva – titrace PAP", titration_report_text(
        f"{cz_day(psg_day)}–{cz_day(issued - timedelta(days=1))}", {
            "dg": ["G47.3 Zástava dýchání ve spánku (apnoe) – titrace PAP",
                   f"Nastavení: CPAP 7 cm H2O, reziduální AHI {psg_ahi}/h."],
            "course": "Start v režimu CPAP 4 cm H2O, postupná titrace tlaku, při 7 cm H2O vymizení dechových událostí "
                      f"a chrápání, bez intolerance. Reziduální AHI {psg_ahi}/h, ODI {tp['metrics']['odi'][0]}/h, "
                      f"T90 {tp['metrics']['t90'][0]} %.",
            "arch": arch_text(tst, tp), "mask": f"{mask}; zvlhčovač nutný – vysychání sliznic HCD.",
            "device": "Löwenstein prisma SOFT max, včetně příslušenství a masky.",
            "rec": titration_recommendation(pg["supine"], pg["lateral"])})))
    lo = pg_day + timedelta(days=2)
    res.append(orl_doc(rr, pid, lo + timedelta(days=rr.randint(0, (psg_day - timedelta(days=4) - lo).days))))
    return res


def s002() -> tuple[str, list[dict], dict]:
    src = json.loads((ROOT / "data/extrahovano/S002_kontrola_PAP.json").read_text(encoding="utf-8"))
    pid, rng = "S002", random.Random(2)
    rep = src["report_prismacloud"]
    res = [patient(pid, "male", date(1966, 5, 1), ("Petr", "Kratochvíl"), "660501/2280")]  # fiktivní identita z PDF
    res.append(condition(pid, 1, "G47.3", "Zástava dýchání ve spánku (apnoe)", date(2022, 9, 1)))
    issued, end = date(2022, 11, 16), date(2026, 11, 15)
    rr = random.Random(f"{pid}-reports")  # nová data z PDF 02 (#80) mimo `rng`: 365 nocí níže zůstává 1:1
    mask = f"{rr.choice(MASKS)}, vel. {rr.choice('SML')}"
    res += device(pid, rep["pristroj"]["model"], "Löwenstein", "CPAP", round(7 * 1.01972, 1), None, issued,
                  rep["pristroj"]["sn"], mask=mask)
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
    res += vitals(pid, when, z["obj"]["tk_sys"], z["obj"]["tk_dia"], z["obj"]["tf"])
    res += s002_history(rr, pid, issued, mask)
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


def unique_names(generated: list) -> None:
    """Každý pacient jiné jméno (na předvedení se dva „Jiří Horák“ pletou). Duplicitu přejmenuje vlastním RNG,
    takže se neposune nic jiného v kohortě; první výskyt (i vzoroví S001, S002) jméno ponechá."""
    seen: set[tuple[str, str]] = set()
    for pid, res, _ in generated:
        p = next(r for r in res if r["resourceType"] == "Patient")
        n = (p.get("name") or [{}])[0]
        key = ((n.get("given") or [""])[0], n.get("family", ""))
        if not n or key not in seen:
            seen.add(key)
            continue
        rng = random.Random(f"{pid}-unique-name")
        firsts, lasts = (FIRST_M, LAST_M) if p.get("gender") == "male" else (FIRST_F, LAST_F)
        options = [(f, la) for f in firsts for la in lasts if (f, la) not in seen]
        key = rng.choice(options)
        n["given"], n["family"] = [key[0]], key[1]
        seen.add(key)


def main() -> int:
    global TODAY, OUT
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="jen vygenerovat a ověřit (CI)")
    ap.add_argument("--patients", type=int, default=60)
    ap.add_argument("--today", type=date.fromisoformat, default=TODAY, help="„dnešek“ dat (testy: 2026-11-27)")
    ap.add_argument("--out", type=Path, default=OUT, help="složka pro bundly")
    args = ap.parse_args()
    TODAY, OUT = args.today, args.out.resolve()
    rng = random.Random(SEED)
    generated = [s001(), s002()] + [synthetic_patient(i, rng) for i in range(10, 10 + args.patients)]
    generated += [niv_patient(*p) for p in NIV_PATIENTS]  # modul NIV (docs/30), vlastní RNG
    unique_names(generated)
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
    print(f"Zapsáno {len(generated)} bundlů ({len(all_res)} resources) do {OUT}")
    print(json.dumps(summary["by_type"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
