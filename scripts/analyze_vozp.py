#!/usr/bin/env python3
"""Agregace dat VoZP „Spánkové poruchy“ (jiná výzva HJB 2026, použitelná i pro nás).

Surová data NEJSOU v gitu (veřejné repo, podmínky poskytovatele). Rozbal zip mimo repo a spusť:
    python3 -I scripts/analyze_vozp.py /cesta/k/rozbalenemu/zipu data/externi/vozp_agregaty.json
Výstup obsahuje jen agregáty za celou kohortu (žádné řádky pojištěnců). Popis: docs/15_DATA_VOZP.md.
"""

import json
import pathlib
import sys

import pandas as pd

SEP, ENC = "|", "cp1250"
DEVICE = "PŘÍSTROJ|DREAMSTATION|AIRSENSE|PRISMA|AIRCURVE|SANDMAN"
RELATED = ("CPAP|BIPAP|BPAP|VPAP|DREAMSTATION|AIRSENSE|PRISMA|SANDMAN|AIRCURVE|AIRFIT|MIRAGE|QUATTRO|FILT|TUBING|"
           "CLIMATELINE|WM 100")
COMORB = {"hypertenze_I10_I15": ("I10", "I11", "I12", "I13", "I15"), "diabetes_E10_E14": ("E10", "E11", "E12", "E13", "E14"),
          "obezita_E66": ("E66",), "fibrilace_I48": ("I48",), "deprese_F32_F33": ("F32", "F33")}


def main(src: pathlib.Path, out: pathlib.Path) -> None:
    p = pd.read_csv(src / "Data/HACKJABRNO_FAC_PACIENTI_SPANEK_ANONYM.csv", sep=SEP, encoding=ENC, dtype=str)
    p["VEK"] = pd.to_numeric(p.VEK_PRI_INDEX_VYKONU)
    p["DZ"] = pd.to_numeric(p.DNY_DO_ZANIKU_VZTAHU, errors="coerce")
    pe = pd.read_csv(src / "Data/HACKJABRNO_FAC_PECE_SPANEK_ANONYM.csv", sep=SEP, encoding=ENC, dtype=str,
                     usecols=["OSOBAID", "DNY_OD_INDEX_VYKONU", "KOD", "DG_A"])
    pe["DNY"] = pd.to_numeric(pe.DNY_OD_INDEX_VYKONU)
    pe["KOD"] = pe.KOD.str.strip()
    zp = pd.read_excel(src / "Hack_jak_Brno_2026_Spankove_poruchy_ciselniky.xlsx", sheet_name="HVLP_IPLP_ZP_STOMA",
                       dtype=str)
    zp["KOD"] = zp.KOD.str.strip()
    rel = zp[zp.NAZEV.str.contains(RELATED, case=False, na=False) | zp.UHRADOVASKUPINA.fillna("").str.startswith("10.04")]
    dev = rel[rel.NAZEV.str.contains(DEVICE, case=False, na=False)
              & ~rel.NAZEV.str.contains("PŘÍSLUŠ|MASKA|FILT", case=False, na=False)]
    acc = set(rel.KOD) - set(dev.KOD)
    first = pe[pe.KOD.isin(set(dev.KOD)) & (pe.DNY >= 0)].groupby("OSOBAID").DNY.min()
    alive = set(p[p.DZ.isna() | (p.DZ > 730)].OSOBAID)
    early = [i for i in first[first <= 365].index if i in alive]
    y2 = set(pe[(pe.DNY > 365) & (pe.DNY <= 730) & pe.KOD.isin(acc | {"25268"})].OSOBAID)
    no_y2 = [i for i in early if i not in y2]
    tele = pe[pe.KOD == "25268"]
    dgp = pe[pe.DG_A.notna()][["OSOBAID", "DG_A"]].drop_duplicates()
    res = {
        "pacientu": len(p), "muzi_pct": round(100 * (p.POHLAVI == "M").mean(), 1),
        "vek_prumer": round(p.VEK.mean(), 1), "vek_median": float(p.VEK.median()),
        "index_PG_25261": int((p.INDEX_KOD == "25261").sum()), "index_PSG_25269": int((p.INDEX_KOD == "25269").sum()),
        "dg_G473_pct": round(100 * (p.INDEX_DG == "G473").mean(), 1),
        "s_pristrojem": int(len(first)), "s_pristrojem_pct": round(100 * len(first) / len(p), 1),
        "dny_k_pristroji_median": float(first.median()), "dny_k_pristroji_p75": float(first.quantile(0.75)),
        "pristroj_do_365_a_pojisteni_do_730": len(early),
        "bez_prislusenstvi_ani_telemetrie_v_roce2": len(no_y2),
        "bez_aktivity_rok2_pct": round(100 * len(no_y2) / max(1, len(early)), 1),
        "telemetricka_kontrola_25268_pacientu": int(tele.OSOBAID.nunique()),
        "telemetricka_kontrola_25268_vykonu": int(len(tele)),
        "telemetrie_mezi_pristrojovymi_pct": round(100 * len(set(tele.OSOBAID) & set(first.index)) / len(first), 1),
        "vek_s_pristrojem_prumer": round(p[p.OSOBAID.isin(first.index)].VEK.mean(), 1),
        "signalni_kody_99977_99979_v_datech": int(pe.KOD.isin(["99977", "99978", "99979"]).sum()),
    }
    for name, pref in COMORB.items():
        res[f"komorbidita_{name}_pct"] = round(100 * dgp[dgp.DG_A.str.startswith(pref)].OSOBAID.nunique() / len(p), 1)
    out.write_text(json.dumps(res, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]))
