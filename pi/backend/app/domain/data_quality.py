"""Data Quality & Artifact Guard pro importy diagnostiky (V3, #53). Nesoulady jen hlásí, nic neopravuje.

- rozsahy hodnot (nefyziologické nebo nemožné hodnoty)
- artefakt tepové frekvence (S001 PSG: max 200/min, min 29,1/min)
- efektivita spánku vs. TST/TRT (kontrola je v domain/sleep.check_sleep_architecture)
- skóre kvality importu pro náhled

Kontrola „počet událostí = index × doba“ záměrně chybí: jmenovatel indexu je hodnoticí doba (bez artefaktů),
ne doba záznamu, takže by dávala falešné poplachy (S001: 286 / 38,8 = 7,4 h vs. 8,35 h analýzy).
"""

from __future__ import annotations

from app.domain.sleep import check_sleep_architecture

# klíč hodnoty → (min, max, popis, jednotka)
RANGES = {
    "ahi": (0, 150, "AHI", "/h"), "odi": (0, 150, "ODI", "/h"), "t90_pct": (0, 100, "T90", "%"),
    "si_pct": (0, 100, "index chrápání", "%"), "spo2_mean_pct": (50, 100, "průměrná SpO2", "%"),
    "spo2_min_pct": (40, 100, "minimální SpO2", "%"), "sleep_efficiency_pct": (0, 100, "efektivita spánku", "%"),
    "tst_min": (0, 1000, "TST", "min"), "trt_min": (0, 1200, "TRT", "min"),
    "height_cm": (100, 230, "výška", "cm"), "weight_kg": (30, 300, "váha", "kg"),
}
HR_MIN, HR_MAX = 30, 180  # tepová frekvence ve spánku mimo tento rozsah = pravděpodobný artefakt
CODES = {"out_of_range", "hr_artifact", "efficiency_mismatch", "tst_mismatch", "missing_position", "missing_value"}
PENALTY = {"high": 25, "medium": 10, "low": 3}


def _w(code: str, severity: str, text: str) -> dict:
    return {"code": code, "severity": severity, "text": text}


def _cs(x: float) -> str:
    return f"{x:g}".replace(".", ",")


def check_ranges(values: dict) -> list[dict]:
    out = []
    for key, v in values.items():
        if key in RANGES and isinstance(v, int | float):
            lo, hi, label, unit = RANGES[key]
            if not lo <= v <= hi:
                out.append(_w("out_of_range", "high", f"{label} {_cs(v)} {unit} je mimo možný rozsah "
                                                      f"{lo}–{hi} {unit}: chyba přepisu nebo exportu?"))
    return out


def check_heart_rate(rows: list[dict]) -> list[dict]:
    """rows: [{faze, prumer?, min?, max?}] (Noxturnal „Tepová frekvence“ po fázích)."""
    bad = []
    for r in rows:
        for k in ("max", "min"):
            v = r.get(k)
            if isinstance(v, int | float) and not HR_MIN <= v <= HR_MAX:
                bad.append(f"{k} {_cs(v)}/min ({r.get('faze', '?')})")
    if not bad:
        return []
    return [_w("hr_artifact", "medium", f"Tepová frekvence mimo fyziologický rozsah {HR_MIN}–{HR_MAX}/min: "
                                        f"{', '.join(bad)}. Pravděpodobný artefakt (pohyb, uvolněný snímač), "
                                        "hodnotu ověřte v záznamu, nepřebírat do závěru.")]


def check_efficiency(tst: float | None, trt: float | None, efficiency: float | None) -> list[dict]:
    res = check_sleep_architecture({}, tst, trt_min=trt, efficiency_pct=efficiency)
    return [_w("efficiency_mismatch", "medium", w) for w in res.warnings]


def summary(warnings: list[dict]) -> dict:
    """Skóre 0–100 z varování kvality dat (vyšší = lepší) pro náhled importu."""
    issues = [w for w in warnings if w["code"] in CODES]
    score = max(0, 100 - sum(PENALTY.get(w["severity"], 0) for w in issues))
    return {"score": score, "issues": len(issues),
            "level": "ok" if score >= 90 else "check" if score >= 60 else "poor"}


if __name__ == "__main__":
    assert check_ranges({"ahi": 38.8, "spo2_min_pct": 69}) == []
    assert check_heart_rate([{"faze": "TRT", "max": 200, "min": 29.1}])[0]["code"] == "hr_artifact"
    assert check_efficiency(353, 478.9, 81.4)[0]["code"] == "efficiency_mismatch"
    print("ok")
