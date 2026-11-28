"""Registr modulů (docs/30). Nový obor = nový záznam zde + konektor cloudu, který zapíše denní Observation."""

from __future__ import annotations

from app.modules.base import Metric, Module, Threshold


def _has_device(kind: str):
    return lambda res: any(kind in (d.get("type", {}).get("text") or "") for d in res.get("Device", []))


SLEEP = Module(
    id="sleep", label="Spánková apnoe (PAP)",
    description="CPAP/APAP: užívání, reziduální AHI, únik, tlak. Hlavní modul FN Brno, vlastní obrazovky v aplikaci.",
    day_code="pap-night", usage_metric="pap-usage", min_hours=4, good_pct=70,
    adherence_source="docs/05 §4.4 (≥ 4 h v ≥ 70 % nocí)", adherence_verified=True,
    metrics=(Metric("pap-usage", "Užití za noc", "h"), Metric("pap-ahi", "Reziduální AHI", "/h"),
             Metric("pap-leak-p95", "Únik P95", "L/min"), Metric("pap-pressure-median", "Tlak medián", "cm[H2O]")),
    clouds=("ResMed AirView", "Löwenstein prismaTSlab"), applies=_has_device("PAP"),
)

NIV = Module(
    id="niv", label="Domácí neinvazivní ventilace (NIV)",
    description="Bilevel ventilátor doma (CHOPN, obezita-hypoventilace, nervosvalová onemocnění): užívání, SpO2, "
                "dechový objem, frekvence, únik, tlak IPAP. Stejní výrobci a cloudy jako PAP.",
    day_code="niv-night", usage_metric="niv-usage", min_hours=4, good_pct=70,
    adherence_source="návrh podle PAP (docs/05 §4.4); pro NIV ověřit u pneumologa", adherence_verified=False,
    metrics=(Metric("niv-usage", "Užití za noc", "h"), Metric("niv-spo2-mean", "SpO2 průměr", "%"),
             Metric("niv-vt", "Dechový objem", "mL"), Metric("niv-rr", "Dechová frekvence", "/min"),
             Metric("niv-leak", "Únik", "L/min"), Metric("niv-ipap", "Tlak IPAP", "cm[H2O]")),
    thresholds=(
        Threshold("niv_low_spo2", "niv-spo2-mean", "<", 88, "high", "Průměrná SpO2 při ventilaci {value} % (< 88 %).",
                  "běžný cíl SpO2 88–92 % u hyperkapnické respirační insuficience; ověřit u pneumologa"),
        Threshold("niv_high_rr", "niv-rr", ">", 25, "medium", "Dechová frekvence {value}/min (> 25/min).",
                  "návrh, ověřit u pneumologa"),
        Threshold("niv_leak", "niv-leak", ">", 40, "medium", "Únik {value} L/min (> 40 L/min), zkontrolovat masku.",
                  "návrh podle praxe u PAP, ověřit"),
    ),
    clouds=("ResMed AirView", "Löwenstein prismaTSlab", "Philips Care Orchestrator"), applies=_has_device("NIV"),
)

MODULES: dict[str, Module] = {m.id: m for m in (SLEEP, NIV)}


def for_patient(res: dict) -> list[Module]:
    return [m for m in MODULES.values() if m.applies(res)]


def is_sleep_patient(res: dict) -> bool:
    """Pacient spánkového centra (dg G47.3). Spánkové statistiky (kohorta, srovnání s VoZP, podobní pacienti)
    počítají jen je, aby se pacienti jiných modulů (např. NIV) nemíchali do oborových ukazatelů."""
    return any(c["code"]["coding"][0].get("code") == "G47.3" for c in res.get("Condition", []))
