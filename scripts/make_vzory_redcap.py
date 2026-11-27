#!/usr/bin/env python3
"""Vzorové soubory pro import REDCap / Excel (docs/06 §4, docs/18): datový slovník REDCap, export záznamů a Excel evidence.

Pacienti jsou z generátoru (data/synthetic/bundles) a z fiktivních identit S001/S002, takže MPI je spáruje s FHIR.
Excel záměrně obsahuje jiný zápis jména/RČ a jeden konflikt hodnot (výška S001) pro demo sjednocení.
    python3 scripts/generate_synthetic.py && python3 scripts/make_vzory_redcap.py
"""
import csv
import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/vzory"
HDR = ["Variable / Field Name", "Form Name", "Section Header", "Field Type", "Field Label",
       "Choices, Calculations, OR Slider Labels", "Field Note", "Text Validation Type OR Show Slider Number",
       "Text Validation Min", "Text Validation Max", "Identifier?", "Branching Logic (Show field only if...)",
       "Required Field?", "Custom Alignment", "Question Number (surveys only)", "Matrix Group Name", "Matrix Ranking?",
       "Field Annotation"]
ESS = ["Četba vsedě", "Sledování televize", "Nečinné sezení na veřejném místě", "Při hodinové jízdě jako spolujezdec",
       "Při odpoledním ležení, když to okolnosti dovolují", "Při hovoru vsedě", "Vsedě, v klidu, po jídle bez alkoholu",
       "V automobilu stojícím několik minut v dopravní zácpě"]
ESS_CH = "0, nikdy | 1, slabá pravděpodobnost | 2, střední pravděpodobnost | 3, značná pravděpodobnost"


def f(name, form, ftype, label, choices="", note="", val="", vmin="", vmax="", ident="", branch="", req="", section="",
      annot=""):
    return [name, form, section, ftype, label, choices, note, val, vmin, vmax, ident, branch, req, "", "", "", "", annot]


DICT = [
    f("record_id", "identifikace", "text", "ID záznamu"),
    f("rc", "identifikace", "text", "Rodné číslo", note="bez lomítka, slouží k párování (MPI)", ident="y", req="y",
      section="Identifikace pacienta"),
    f("prijmeni", "identifikace", "text", "Příjmení", ident="y", req="y"),
    f("jmeno", "identifikace", "text", "Jméno", ident="y", req="y"),
    f("datum_narozeni", "identifikace", "text", "Datum narození", val="date_dmy", ident="y"),
    f("pohlavi", "identifikace", "radio", "Pohlaví", "1, muž | 2, žena"),
    f("pojistovna", "identifikace", "text", "Zdravotní pojišťovna (kód)", val="integer"),
    f("ridic", "identifikace", "radio", "Řízení motorového vozidla", "0, neřídí | 1, sk. B | 2, profesionální řidič"),
    f("datum_vstupu", "vstupni_vysetreni", "text", "Datum vstupního vyšetření", val="date_dmy", section="Antropometrie"),
    f("vyska_cm", "vstupni_vysetreni", "text", "Výška (cm)", val="number", vmin="50", vmax="250"),
    f("vaha_kg", "vstupni_vysetreni", "text", "Váha (kg)", val="number", vmin="20", vmax="350"),
    f("vaha_zpusob", "vstupni_vysetreni", "radio", "Váha zjištěna", "1, zváženo | 2, dotazem"),
    f("bmi", "vstupni_vysetreni", "calc", "BMI", "round([vaha_kg]/(([vyska_cm]/100)*([vyska_cm]/100)),1)"),
    f("obvod_krku_cm", "vstupni_vysetreni", "text", "Obvod krku (cm)", val="number", vmin="20", vmax="80"),
    f("obvod_pasu_cm", "vstupni_vysetreni", "text", "Obvod pasu (cm)", val="number", vmin="40", vmax="250"),
    f("tk_sys", "vstupni_vysetreni", "text", "TK systolický (mmHg)", val="integer", vmin="60", vmax="260"),
    f("tk_dia", "vstupni_vysetreni", "text", "TK diastolický (mmHg)", val="integer", vmin="30", vmax="160"),
    f("komorbidity", "vstupni_vysetreni", "checkbox", "Komorbidity",
      "1, arteriální hypertenze | 2, diabetes mellitus 2. typu | 3, obezita | 4, fibrilace síní | 5, ICHS | 6, deprese | 7, GERD",
      section="Anamnéza"),
    f("koureni", "vstupni_vysetreni", "radio", "Kouření", "0, nekouří | 1, kouří | 2, bývalý kuřák"),
    *[f(f"ess_{i + 1}", "ess", "radio", t, ESS_CH, section="Epworthská škála spavosti" if i == 0 else "")
      for i, t in enumerate(ESS)],
    f("ess_total", "ess", "calc", "ESS celkem (0–24)", " + ".join(f"[ess_{i}]" for i in range(1, 9))),
    f("typ_studie", "spankova_studie", "radio", "Typ vyšetření", "1, polygrafie (PG) | 2, polysomnografie (PSG) | 3, titrace PSG",
      section="Spánková studie"),
    f("datum_studie", "spankova_studie", "text", "Datum vyšetření", val="date_dmy"),
    f("pristroj_studie", "spankova_studie", "text", "Přístroj (např. NOX T3)"),
    f("ahi", "spankova_studie", "text", "AHI (/h)", val="number", vmin="0", vmax="150"),
    f("odi", "spankova_studie", "text", "ODI (/h)", val="number", vmin="0", vmax="150"),
    f("t90_pct", "spankova_studie", "text", "T90 (% času SpO2 < 90 %)", val="number", vmin="0", vmax="100"),
    f("spo2_prumer", "spankova_studie", "text", "Průměrná SpO2 (%)", val="number", vmin="50", vmax="100"),
    f("spo2_min", "spankova_studie", "text", "Minimální SpO2 (%)", val="number", vmin="30", vmax="100"),
    f("si_pct", "spankova_studie", "text", "Snore index (%)", val="number", vmin="0", vmax="100"),
    f("datum_vydeje", "terapie", "text", "Datum výdeje přístroje", val="date_dmy", section="PAP terapie"),
    f("vyrobce", "terapie", "radio", "Výrobce přístroje", "1, ResMed | 2, Löwenstein | 3, Philips | 4, jiný"),
    f("model", "terapie", "text", "Model přístroje"),
    f("rezim", "terapie", "radio", "Režim", "1, CPAP | 2, APAP | 3, BiPAP | 4, ASV"),
    f("tlak_min", "terapie", "text", "Tlak min (cm H2O)", val="number", vmin="3", vmax="25"),
    f("tlak_max", "terapie", "text", "Tlak max (cm H2O)", val="number", vmin="3", vmax="25", branch="[rezim] = '2'"),
    f("maska", "terapie", "radio", "Typ masky", "1, nosní | 2, oronazální | 3, nosní polštářky"),
    f("zvlhcovac", "terapie", "yesno", "Zvlhčovač"),
    f("datum_kontroly", "kontrola", "text", "Datum kontroly", val="date_dmy", section="Kontrola PAP (opakovaný formulář)"),
    f("dni_ge4h_pct", "kontrola", "text", "Noci s užitím ≥ 4 h (%)", val="number", vmin="0", vmax="100"),
    f("prumer_uziti_h", "kontrola", "text", "Průměrné užití (h/noc)", val="number", vmin="0", vmax="24"),
    f("ahi_rezidualni", "kontrola", "text", "Reziduální AHI (AHI flow, /h)", val="number", vmin="0", vmax="150"),
    f("unik_p95", "kontrola", "text", "Únik P95 (l/min)", val="number", vmin="0", vmax="200"),
    f("ess_kontrola", "kontrola", "text", "ESS při kontrole", val="integer", vmin="0", vmax="24"),
    f("vzp_kod", "kontrola", "radio", "Signální kód VZP", "99977, nechodí na kontroly | 99978, chodí + není dobrá spolupráce | 99979, chodí + je dobrá spolupráce"),
]


def patients():
    out = []
    for pid in ["S001", "S002", "S010", "S011", "S012"]:
        b = json.loads((ROOT / f"data/synthetic/bundles/{pid}.json").read_text(encoding="utf-8"))
        res = [e["resource"] for e in b["entry"]]
        pat = next(r for r in res if r["resourceType"] == "Patient")
        rc = next(i["value"] for i in pat["identifier"] if i["system"].endswith("/rcis"))
        obs = {}
        for r in res:
            if r["resourceType"] == "Observation" and "valueQuantity" in r:
                c = r["code"]["coding"][0]["code"]
                obs.setdefault(c, r["valueQuantity"]["value"])
            if r["resourceType"] == "Observation" and r["code"]["coding"][0]["code"] == "ess-total":
                obs.setdefault("ess", r["valueInteger"])
        dev = next((r for r in res if r["resourceType"] == "Device"), None)
        use = next((r for r in res if r["resourceType"] == "DeviceUseStatement"), None)
        pg = next((r for r in res if r["resourceType"] == "DiagnosticReport" and r["id"].split("-")[1] == "pg"), None)
        out.append(dict(pid=pid, rc=rc, family=pat["name"][0]["family"], given=pat["name"][0]["given"][0],
                        birth=pat["birthDate"], sex=pat["gender"], obs=obs, dev=dev, use=use, pg=pg))
    return out


def dmy(iso):
    y, m, d = iso[:10].split("-")
    return f"{d}.{m}.{y}"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / "redcap_datovy_slovnik.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh); w.writerow(HDR); w.writerows(DICT)
    ps = patients()
    cols = ["record_id", "redcap_repeat_instrument", "redcap_repeat_instance", "rc", "prijmeni", "jmeno", "datum_narozeni",
            "pohlavi", "vyska_cm", "vaha_kg", "obvod_krku_cm", "ess_total", "typ_studie", "datum_studie", "ahi", "odi",
            "t90_pct", "datum_vydeje", "vyrobce", "model", "rezim", "tlak_min"]
    with open(OUT / "redcap_export_zaznamy.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh); w.writerow(cols)
        for n, p in enumerate(ps, start=1):
            o, dev = p["obs"], p["dev"]
            maker = {"ResMed": "1", "Löwenstein": "2"}.get(dev["manufacturer"], "4") if dev else ""
            w.writerow([n, "", "", p["rc"], p["family"], p["given"], dmy(p["birth"]), "1" if p["sex"] == "male" else "2",
                        o.get("8302-2", ""), o.get("29463-7", ""), o.get("neck-circ", ""), o.get("ess", ""),
                        "1" if p["pg"] else "", dmy(p["pg"]["effectiveDateTime"]) if p["pg"] else "",
                        o.get("ahi", ""), o.get("odi", ""), o.get("t90", ""),
                        dmy(p["use"]["timingPeriod"]["start"]) if p["use"] else "", maker,
                        dev["deviceName"][0]["name"] if dev else "", "2" if dev else "",
                        dev["property"][1]["valueQuantity"][0]["value"] if dev else ""])
    wb = Workbook(); ws = wb.active; ws.title = "Evidence"
    hdr = ["Příjmení a jméno", "RČ", "Datum PG", "AHI", "ESS", "Výška", "Váha", "Přístroj", "Výdej", "Poznámka"]
    ws.append(hdr)
    for c in ws[1]:
        c.font = Font(bold=True)
    for p in ps[:4]:
        o = p["obs"]
        rc = p["rc"]
        height = o.get("8302-2", "")
        note = ""
        if p["pid"] == "S001":
            height, note = 157, "výška dle pacientky (v REDCap 158 změřeno)"
        if p["pid"] == "S010":
            rc = f"{rc[:6]}/{rc[6:]}"  # jiný zápis RČ s lomítkem
        ws.append([f"{p['family'].upper()} {p['given']}", rc, dmy(p["pg"]["effectiveDateTime"]) if p["pg"] else "",
                   o.get("ahi", ""), o.get("ess", ""), height, o.get("29463-7", ""),
                   p["dev"]["deviceName"][0]["name"] if p["dev"] else "",
                   dmy(p["use"]["timingPeriod"]["start"]) if p["use"] else "", note])
    ws.append(["NOVÝ Pacient (jen v Excelu)", "", "", 22.4, 12, 181, 96, "", "", "chybí RČ → ruční párování"])
    for col, width in zip("ABCDEFGHIJ", (28, 14, 12, 7, 6, 7, 7, 22, 12, 40)):
        ws.column_dimensions[col].width = width
    wb.save(OUT / "excel_evidence_spankove_centrum.xlsx")
    print("ok:", ", ".join(p.name for p in sorted(OUT.iterdir())))


if __name__ == "__main__":
    main()
