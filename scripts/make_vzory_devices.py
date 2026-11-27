#!/usr/bin/env python3
"""Vzorové exporty přístrojů pro importy (docs/06, docs/18 §1) → data/vzory/. Jen stdlib.

    python3 scripts/generate_synthetic.py && python3 scripts/make_vzory_devices.py

- nox_S001_pg.json / nox_S001_psg.json   „digitální export“ Noxturnal 1:1 z data/extrahovano/S001_*.json
- nox_S001_pg_report.txt                 textová vrstva PDF reportu PG (vstup pro PDF parser, #31)
- prismats_S002_noci.csv                 CSV export prismaTS (Löwenstein): noci S002, tlak v hPa
- airview_S011_compliance.csv            compliance export AirView (ResMed): posledních 30 nocí S011

Formáty jsou SIMULOVANÉ podle veřejné dokumentace výrobců (sloupce ověřit na prvním skutečném exportu).
Identita pacientů je fiktivní (RČ s neplatnou kontrolní číslicí), hodnoty sedí s FHIR kohortou.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/vzory"
HPA_TO_CMH2O = 1.01972


def bundle(pid: str) -> list[dict]:
    f = ROOT / f"data/synthetic/bundles/{pid}.json"
    if not f.exists():
        raise SystemExit("Žádné bundly. Nejdřív: python3 scripts/generate_synthetic.py")
    return [e["resource"] for e in json.loads(f.read_text(encoding="utf-8"))["entry"]]


def identity(res: list[dict]) -> dict:
    p = res[0]
    rc = next((i["value"] for i in p["identifier"] if "rcis" in i["system"]), None)
    return {"family": p["name"][0]["family"], "given": p["name"][0]["given"][0], "birth_date": p["birthDate"],
            "rc": f"{rc[:6]}/{rc[6:]}" if rc else None}


def nights(res: list[dict]) -> list[dict]:
    out = []
    for o in sorted((r for r in res if "-papnight-" in r["id"]),
                    key=lambda r: r["effectiveDateTime"]):
        c = {x["code"]["coding"][0]["code"]: x.get("valueQuantity", {}).get("value", x.get("valueBoolean"))
             for x in o["component"]}
        out.append({"date": o["effectiveDateTime"][:10], **c})
    return out


def hm(hours: float) -> str:
    m = round(hours * 60)
    return f"{m // 60}:{m % 60:02d}"


def nox() -> None:
    src = json.loads((ROOT / "data/extrahovano/S001_diagnostika_a_titrace.json").read_text(encoding="utf-8"))
    who = identity(bundle("S001"))
    dg, tit = src["vysetreni_1_diagnostika"], src["vysetreni_2_titrace"]
    pat = {"last_name": who["family"], "first_name": who["given"], "date_of_birth": who["birth_date"], "sex": "F"}
    common = {"_simulovano": "Struktura odvozená z reportu Noxturnal (docs/06 §2). Fiktivní identita.",
              "software": "Noxturnal", "device": dg["pristroj"]}
    pg = {**common, "study_type": "PG", "recording_date": "2026-10-30",
          "patient": {**pat, "national_id": who["rc"]},
          "recording": {"analysis_time": dg["doba_analyzy"], "signal_quality_pct": dg["kvalita_zaznamu_pct"]},
          "anthropometry": dg["antropometrie"], "vitals": dg["vitalni"], "ess": dg["ess"],
          "summary": dg["prehled"], "respiratory_events": dg["respiracni_udalosti"], "oximetry_pulse": dg["spo2_tf"],
          "conclusion": dg["zaver"]}
    psg = {**common, "study_type": "PSG", "subtype": "titration", "recording_date": "2026-11-10",
           "patient": pat,  # bez RČ → demo párování jméno + datum narození (docs/05 §6)
           "anthropometry": tit["antropometrie"], "vitals": tit["vitalni"], "ess": tit["ess"],
           "sleep_architecture": tit["architektura_spanku"], "arousal": tit["arousal"],
           "heart_rate": tit["tepova_frekvence"], "respiratory_on_therapy": tit["respiracni_na_terapii"],
           "conclusion": tit["vysledek"]}
    for name, data in (("nox_S001_pg.json", pg), ("nox_S001_psg.json", psg)):
        (OUT / name).write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    s, r = dg["spo2_tf"], dg["respiracni_udalosti"]
    lines = ["Noxturnal                                            Report limitované polygrafie",
             f"Pacient: {who['family']} {who['given']}    Datum narození: {who['birth_date']}    RČ: {who['rc']}",
             f"Datum záznamu: 30.10.2026    Přístroj: {dg['pristroj']}    Doba analýzy: {dg['doba_analyzy']}",
             f"Kvalita záznamu: {dg['kvalita_zaznamu_pct']} %", "",
             "Přehled respiračních událostí",
             f"{'Událost':<26}{'Celkem /h':>10}{'Na zádech':>11}{'Na boku':>9}{'Počet':>7}"]
    lines += [f"{x['udalost']:<26}{x['index_celkem_h']:>10}{'':>11}{'':>9}{x['pocet']:>7}" for x in r["radky"]]
    lines += ["", "Saturace kyslíkem a tepová frekvence",
              f"ODI {s['odi_h']} /h   SpO2 průměr {s['spo2_prumer_pct']} %   SpO2 min {s['spo2_min_pct']} %",
              f"SpO2 < 90 %: {s['spo2_pod_90_pct']} % ({s['spo2_pod_90_min']} min)   "
              f"SpO2 ≤ 88 %: {s['spo2_do_88_pct']} % ({s['spo2_do_88_min']} min)",
              f"TF průměr {s['tf_prumer']} /min   max {s['tf_max']}   min {s['tf_min']}",
              f"Chrápání: {r['chrapani_pct']} % ({r['chrapani_trvani_min']} min)   "
              f"Dechová frekvence {r['dechova_frekvence_min']} /min", "",
              f"AHI {dg['prehled']['ahi']} /h    ODI {dg['prehled']['odi']} /h    SI {dg['prehled']['si_pct']} %", "",
              "Závěr:", dg["zaver"]]
    (OUT / "nox_S001_pg_report.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")


def prismats() -> None:
    res = bundle("S002")
    who, dev = identity(res), next(r for r in res if r["resourceType"] == "Device")
    rows = [n for n in nights(res) if n["date"] <= "2026-11-15"]  # export ke dni reportu prismaCLOUD
    with open(OUT / "prismats_S002_noci.csv", "w", encoding="utf-8-sig", newline="") as f:
        f.write(f"Pacient;{who['family']} {who['given']}\nDatum narození;{who['birth_date']}\n"
                f"Přístroj;{dev['deviceName'][0]['name']}\nSériové číslo;{dev['serialNumber']}\n"
                f"Období;{rows[0]['date']} - {rows[-1]['date']}\n\n")
        w = csv.writer(f, delimiter=";")
        w.writerow(["Datum", "Doba užití [h:mm]", "AHI [1/h]", "Únik medián [l/min]", "Únik P95 [l/min]",
                    "Tlak medián [hPa]", "Tlak P90 [hPa]", "Zvlhčovač"])
        for n in rows:
            used = bool(n["pap-usage"])
            p = round(n["pap-pressure-median"] / HPA_TO_CMH2O, 1) if used else ""  # zdroj v hPa
            w.writerow([n["date"], hm(n["pap-usage"]), str(round(n["pap-ahi"], 1)).replace(".", ",") if used else "",
                        "0" if used else "", str(round(n["pap-leak-p95"], 1)).replace(".", ",") if used else "",
                        str(p).replace(".", ","), str(p).replace(".", ","), ("ano" if n["pap-humidifier"] else "ne")
                        if used else ""])


def airview() -> None:
    res = bundle("S011")
    who = identity(res)
    rows = nights(res)[-30:]  # AirView drží podrobná data 30 dní
    with open(OUT / "airview_S011_compliance.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["patient_last_name", "patient_first_name", "date_of_birth", "device", "date", "usage_hours",
                    "ahi", "leak_95_l_min", "pressure_median_cmh2o"])
        for n in rows:
            used = bool(n["pap-usage"])
            w.writerow([who["family"], who["given"], who["birth_date"], "AirSense 10 AutoSet", n["date"],
                        round(n["pap-usage"], 2), round(n["pap-ahi"], 1) if used else "",
                        round(n["pap-leak-p95"], 1) if used else "", round(n["pap-pressure-median"], 1) if used else ""])


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    nox()
    prismats()
    airview()
    print("Zapsáno do data/vzory: nox_S001_pg.json, nox_S001_psg.json, nox_S001_pg_report.txt, "
          "prismats_S002_noci.csv, airview_S011_compliance.csv")
