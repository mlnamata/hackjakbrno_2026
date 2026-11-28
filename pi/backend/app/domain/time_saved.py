"""Počítadlo ušetřeného času (vylepšení A4, docs/05 §4.8, #46).

Základ od zadavatelky (MVDr. Pavlacká, konzultace): 1 pacient = 20 min administrativy, úspora 1 200 h ročně.
Rozpad na kroky je náš odhad, aby počítadlo rostlo po jednotlivých akcích (součet 20 min).
"""

from __future__ import annotations

from collections import Counter

MINUTES = {"questionnaire": 5, "diagnostics_import": 8, "pap_import": 4, "report": 3}
LABELS = {"questionnaire": "dotazník ESS + antropometrie bez přepisu", "diagnostics_import": "import diagnostiky "
          "(tabulky do zprávy)", "pap_import": "import reportu z PAP cloudu", "report": "zpráva ze šablony"}
ASSUMPTIONS = {"base": "1 pacient = 20 min administrativy, úspora 1 200 h ročně (údaje zadavatelky z konzultace)",
               "split": "rozpad 5 + 8 + 4 + 3 min je odhad týmu", "minutes_per_event": MINUTES, "labels": LABELS}


def compute(events: list[str]) -> dict:
    """events: seznam aktivit (klíče MINUTES). Neznámé aktivity se ignorují."""
    n = Counter(e for e in events if e in MINUTES)
    by = {k: n[k] * m for k, m in MINUTES.items()}
    return {"minutes": sum(by.values()), "by_activity": by, "counts": dict(n), "assumptions": ASSUMPTIONS}


if __name__ == "__main__":
    r = compute(["questionnaire", "diagnostics_import", "pap_import", "report", "neco"])
    assert r["minutes"] == 20 and r["by_activity"]["questionnaire"] == 5
    print("ok")
