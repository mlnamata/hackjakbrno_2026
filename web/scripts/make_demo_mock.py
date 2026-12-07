#!/usr/bin/env python3
"""Offline ukázková data webu (web/public/mock): přehled, kalendář, zprávy, dotazníky, žádosti, telemetrie.

Web je použije, když backend na Pi neodpovídá nebo při NEXT_PUBLIC_DEMO_OFFLINE=1 (lib/api.ts, tabulka MOCK).
Jména, RČ a data narození bere z deterministické syntetické kohorty, aby offline ukázka seděla s daty na Pi:

    python3 scripts/generate_synthetic.py       # z kořene repa, zapíše data/synthetic/bundles (mimo git)
    python3 web/scripts/make_demo_mock.py       # doplní a zapíše web/public/mock/*.json

Všechno je vymyšlené (AGENTS.md §3): osoby z generátoru, RČ s neplatnou kontrolní číslicí, žádná skutečná data.
Texty zpráv a poznámek odpovídají backendu (pi/backend/app/seed/demo_state.py). Deterministické: stejný seed,
stejné soubory. „Dnešek“ ukázky je 27. 11. 2026 (stejně jako generátor kohorty).
"""

from __future__ import annotations

import json
import random
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MOCK = ROOT / "web/public/mock"
BUNDLES = ROOT / "data/synthetic/bundles"
TODAY = date(2026, 11, 27)  # pátek
rng = random.Random("clinicflow-web-mock")


def dump(name: str, data: object) -> None:
    (MOCK / name).write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def at(d: date, hh: int, mm: int = 0) -> str:
    return datetime(d.year, d.month, d.day, hh, mm).isoformat(timespec="minutes")


def ago(days: float, hour: float = 9) -> str:
    """Místní čas (Europe/Prague, +01:00 v listopadu), ať web ukáže stejnou hodinu."""
    t = datetime(TODAY.year, TODAY.month, TODAY.day) + timedelta(hours=hour) - timedelta(days=days)
    return t.isoformat(timespec="seconds") + "+01:00"


# ---------- pacienti: jméno, RČ, datum narození z kohorty ----------
patients = json.loads((MOCK / "patients.json").read_text(encoding="utf-8"))
for row in patients:
    f = BUNDLES / f"{row['id']}.json"
    if not f.exists():
        continue
    res = json.loads(f.read_text(encoding="utf-8"))
    p = next(e["resource"] for e in res["entry"] if e["resource"]["resourceType"] == "Patient")
    n = (p.get("name") or [{}])[0]
    row["name"] = " ".join([*n.get("given", []), n.get("family", "")]).strip() or None
    rc = next((i["value"] for i in p.get("identifier", []) if i.get("system", "").endswith("/rcis")), None)
    row["rc"] = f"{rc[:6]}/{rc[6:]}" if rc and len(rc) > 6 else rc
    row["birth_date"] = p.get("birthDate")
dump("patients.json", patients)
by_id = {r["id"]: r for r in patients}
disp = lambda pid: by_id[pid]["display"]  # noqa: E731
pap = [r["id"] for r in patients if r.get("on_pap")]
FEATURED = ["S011", "S001", "S002"]

# ---------- přehled ----------
ov = json.loads((MOCK / "analytics-overview.json").read_text(encoding="utf-8"))
ov["today"] = TODAY.isoformat()
dump("analytics-overview.json", ov)

dump("time-saved.json", {
    "period": "today", "minutes": 172, "by_activity": {"questionnaire": 60, "diagnostics_import": 48, "pap_import": 40, "report": 24},
    "counts": {"questionnaire": 12, "diagnostics_import": 6, "pap_import": 10, "report": 8},
    "assumptions": {"base": "1 pacient = 20 min administrativy, úspora 1 200 h ročně (údaje zadavatelky z konzultace)",
                    "split": "rozpad 5 + 8 + 4 + 3 min je odhad týmu"}})

# ---------- kalendář: tento a příští týden ----------
KINDS = {"kontrola-pap": ("Kontrola PAP", 30, "ambulance"), "prvni-vysetreni": ("První vyšetření", 45, "ambulance"),
         "predani-pg": ("Polygrafie: nasazení přístroje", 30, "ambulance"), "komponenty": ("Výdej a výběr komponent", 20, "ambulance"),
         "psg": ("Polysomnografie (hospitalizace)", 18 * 60, "lab"), "titrace": ("Titrace PAP (hospitalizace)", 18 * 60, "lab"),
         "jine": ("Jiné", 30, "ambulance")}
AMB = ["Ambulance 1", "Ambulance 2"]
BEDS = [f"Pokoj {n}" for n in range(1, 6)]
dump("appointments-meta.json", {"today": TODAY.isoformat(), "kinds": [
    {"code": k, "label": v[0], "minutes": v[1], "resources": BEDS if v[2] == "lab" else AMB} for k, v in KINDS.items()]})
NOTES = {"kontrola-pap": [None, None, "roční kontrola", "kontrola těsnosti masky", "po 2 měsících terapie"],
         "prvni-vysetreni": ["první návštěva, přinést zprávu praktického lékaře", "doporučení od praktika"],
         "predani-pg": ["nasazení domácí polygrafie, poučení"], "komponenty": ["výběr masky", "výměna filtrů a hadice", None],
         "jine": ["konzultace výsledků"], "psg": ["diagnostická noc"], "titrace": ["titrace tlaku"]}
WEIGHTS = [("kontrola-pap", 52), ("prvni-vysetreni", 14), ("predani-pg", 12), ("komponenty", 14), ("jine", 8)]
order = FEATURED + [p for p in by_id if p not in FEATURED]
rng.shuffle(order[3:])
cursor = 0
appts: list[dict] = []
monday = TODAY - timedelta(days=TODAY.weekday())


def nxt() -> str:
    global cursor
    pid = order[cursor % len(order)]
    cursor += 1
    return pid


def add(pid: str, kind: str, res: str, start: datetime, status: str = "booked") -> None:
    mins = KINDS[kind][1]
    end = start + timedelta(minutes=mins)
    appts.append({"id": f"demo-{len(appts) + 1:03d}", "patient_id": pid, "display": disp(pid),
                  "start": start.isoformat(timespec="minutes"), "end": end.isoformat(timespec="minutes"), "minutes": mins,
                  "kind": kind, "kind_label": KINDS[kind][0], "resource": res, "note": rng.choice(NOTES[kind]),
                  "status": status, "source": "clinicflow",
                  "confirmation": ("confirmed" if start.date() <= TODAY + timedelta(days=2) and rng.random() < 0.7 else "pending")})


for week in range(2):
    for wd in range(5):
        d = monday + timedelta(days=7 * week + wd)
        for res in AMB if wd in (1, 3) or d == TODAY else AMB[:1]:
            t = datetime(d.year, d.month, d.day, 7, 30)
            while t.hour < 15:
                if 11 <= t.hour < 12:  # polední pauza
                    t = t.replace(hour=12, minute=0)
                    continue
                if rng.random() < 0.18:  # volné okno
                    t += timedelta(minutes=30)
                    continue
                kind = rng.choices([k for k, _ in WEIGHTS], [w for _, w in WEIGHTS])[0]
                add(nxt(), kind, res, t, "fulfilled" if d < TODAY else "booked")
                t += timedelta(minutes=KINDS[kind][1] + rng.choice([0, 0, 10, 15]))
        for i, bed in enumerate(BEDS[: rng.randint(2, 4)]):
            add(nxt(), "psg" if i % 2 == 0 else "titrace", bed, datetime(d.year, d.month, d.day, 13, 0), "fulfilled" if d < TODAY else "booked")
# S011 (příběh ukázky) má dnes kontrolu jako první
first = next(a for a in appts if a["start"].startswith(TODAY.isoformat()) and a["resource"] == "Ambulance 1")
first.update(patient_id="S011", display=disp("S011"), kind="kontrola-pap", kind_label=KINDS["kontrola-pap"][0],
             note="kontrola po 3 měsících, únik masky", confirmation="confirmed")
dump("appointments.json", appts)
dump("closed-days.json", [{"day": "2026-12-24", "reason": "Štědrý den"}, {"day": "2026-12-25", "reason": "1. svátek vánoční"}])

# ---------- zprávy od pacientů (vlákna) ----------
THREADS = [("S011", "Maska", "Dobrý den, maska mi v noci uniká a budí mě to. Mám ji víc utáhnout?", 0, 7),
           ("S014", "Přístroj", "Přístroj ráno hlásí vysoký únik, ale maska sedí dobře. Je to v pořádku?", 0, 6),
           ("S021", "Termín", "Můžu si přesunout kontrolu o týden později? Budu na služební cestě.", 1, 18),
           ("S002", "Vyšetření", "Jak dopadlo noční vyšetření? Kdy se dozvím výsledek?", 1, 9),
           ("S033", "Jiné", "Jedu na dovolenou do Chorvatska, potřebuji potvrzení pro letiště na přístroj?", 2, 20)]
dump("threads.json", [{"id": i + 1, "patient_id": pid, "patient_display": disp(pid), "topic_label": topic, "status": "open",
                       "unread": 1, "updated_at": ago(d, h), "last": {"author": "patient", "text": text}}
                      for i, (pid, topic, text, d, h) in enumerate(THREADS)])

# ---------- zprávy pro lékaře (horní upozornění na přehledu) ----------
dump("staff-messages.json", [
    {"id": 1, "created_at": ago(0, 7), "patient_id": "S011", "title": "Dotazník před kontrolou: ESS 13 (+4)",
     "text": "Kateřina Pokorná vyplnila dotazník před dnešní kontrolou, denní spavost se zhoršila. Uvádí únik masky.",
     "severity": "medium", "read": False},
    {"id": 2, "created_at": ago(0, 6), "patient_id": "S012", "title": "3 noci bez přístroje",
     "text": "Telemonitoring: přístroj nepoužit 3 noci po sobě. Doporučeno kontaktovat pacientku.", "severity": "high", "read": False},
])

# ---------- dotazníky z tabletu a aplikace ----------
SUBS = [("S011", "tablet", 13, "Středně těžká spavost", 31.2, "Dotazník před kontrolou", 0, 7.2),
        ("S025", "telefon", 7, "Normální spavost", 27.4, "Vstupní dotazník", 0, 6.5),
        ("S040", "tablet", 16, "Těžká spavost", 34.9, "Vstupní dotazník", 1, 14.7),
        ("S018", "aplikace", 9, "Hraniční spavost", 29.1, "Dotazník před kontrolou", 1, 10.2),
        ("S052", "tablet", 11, "Lehká spavost", 26.0, "Vstupní dotazník", 2, 13.4)]
dump("kiosk-submissions.json", [{"id": i + 1, "patient_id": pid, "patient_display": disp(pid), "submitted_at": ago(d, h),
                                 "device": dev, "ess_total": ess, "label": label, "title": title, "bmi": bmi, "stored": "fhir"}
                                for i, (pid, dev, ess, label, bmi, title, d, h) in enumerate(SUBS)])

# ---------- žádosti o pomůcky z aplikace ----------
LBL = {"maska": "Maska", "filtry": "Filtry", "hadice": "Hadice", "zvlhcovac": "Zvlhčovač"}
REQS = [("S011", ["maska"], "maska začíná praskat u nosu", "open", 0.2),
        ("S017", ["filtry", "hadice"], None, "open", 0.8),
        ("S029", ["zvlhcovac"], "zvlhčovač má prasklou komoru", "ready", 2.0),
        ("S001", ["filtry"], "filtr je šedý, vyměnil bych ho", "open", 3.0)]
STATUS = {"open": "Nová", "ready": "Připraveno k vyzvednutí", "done": "Vydáno", "rejected": "Zamítnuto"}
dump("component-requests.json", [
    {"id": i + 1, "patient_id": pid, "patient_display": disp(pid), "created_at": ago(d, 9), "updated_at": ago(d / 2, 11),
     "components": comps, "labels": [LBL[c] for c in comps], "note": note, "status": st, "status_label": STATUS[st], "reason": None,
     "entitled": {c: True for c in comps}, "due": {c: None for c in comps}}
    for i, (pid, comps, note, st, d) in enumerate(REQS)])

# ---------- úkoly ambulance (kalendář) ----------
dump("todos.json", {"open": [
    {"id": 1, "text": "Zavolat S012 kvůli 3 nocím bez přístroje", "due": TODAY.isoformat(), "done": False, "overdue": False, "created_by": "Lékař", "done_by": None},
    {"id": 2, "text": "Objednat S040 na první vyšetření (ESS 16)", "due": (TODAY + timedelta(days=3)).isoformat(), "done": False, "overdue": False, "created_by": "Sestra", "done_by": None},
    {"id": 3, "text": "Připravit masku velikosti M pro S011", "due": (TODAY - timedelta(days=1)).isoformat(), "done": False, "overdue": True, "created_by": "Sestra", "done_by": None}],
    "done": [{"id": 4, "text": "Odeslat zprávu z polygrafie S002", "due": None, "done": True, "overdue": False, "created_by": "Lékař", "done_by": "Lékař"}]})

# ---------- telemetrie k vykázání ----------
TELE = [("S010", 30, 100.0, "good", 1.7), ("S016", 29, 90.0, "good", 1.7), ("S001", 30, 93.3, "good", 1.9), ("S017", 28, 93.0, "good", 1.8)]
dump("telemetry-eligible.json", [
    {"patient_id": pid, "patient_display": disp(pid), "nights": n, "last_data": (TODAY - timedelta(days=1)).isoformat(),
     "summary": {"pct_ge4h": pct, "category": cat, "ahi_mean": ahi}, "alerts": [],
     "note": "data za 30 dní z PAP cloudu, podmínky VZP ověřit"} for pid, n, pct, cat, ahi in TELE])

print(f"Zapsáno do {MOCK.relative_to(ROOT)}: {len(patients)} pacientů (jména: {sum(1 for r in patients if r.get('name'))}), "
      f"{len(appts)} termínů, {len(THREADS)} vláken, {len(SUBS)} dotazníků, {len(REQS)} žádostí, {len(TELE)} telemetrií")
