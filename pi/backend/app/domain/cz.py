"""České formátování textů pro lidi (varování, upozornění): desetinná čárka, datum „28. 11. 2026“, názvy pomůcek."""

from __future__ import annotations

from datetime import date

ITEM_CS = {"maska": "maska", "filtry": "filtry", "hadice": "hadice", "zvlhcovac": "zvlhčovač",
           "pristroj": "přístroj"}


def num(x: float | int | None, digits: int = 1) -> str:
    """30.0 → „30,0“; None → „údaj chybí“."""
    if x is None:
        return "údaj chybí"
    return f"{x:.{digits}f}".replace(".", ",")


def day(d: date | str | None) -> str:
    """date(2026, 11, 28) nebo „2026-11-28“ → „28. 11. 2026“."""
    if d is None:
        return "údaj chybí"
    x = d if isinstance(d, date) else date.fromisoformat(str(d)[:10])
    return f"{x.day}. {x.month}. {x.year}"


def g(x: float | int) -> str:
    """313.4 → „313,4“, 353.0 → „353“ (bez zbytečné nuly)."""
    return f"{x:g}".replace(".", ",")
