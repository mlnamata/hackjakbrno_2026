"""Postupné upozornění na nepoužívání PAP (docs/19). Čistě deterministické, bez I/O.

Série = noci těsně před dneškem, kdy pacient používal přístroj < 4 h nebo bez dat. Série počítáme od včerejší noci
zpět, nejdále do výdeje přístroje. „Epizoda“ je den první noci série: dokud série trvá, zůstává stejná, takže
každé upozornění odejde za epizodu jen jednou. Po obnovení užívání a novém výpadku vznikne nová epizoda.
"""

from __future__ import annotations

from datetime import date, timedelta

from app.domain.alerts import MIN_HOURS, Night

MAX_LOOKBACK_DAYS = 90


def non_use_streak(nights: dict[date, Night], today: date, device_issued: date | None,
                   excused: set[date] | None = None) -> tuple[int, date | None]:
    """→ (počet nocí v sérii, den první noci série). Bez přístroje nebo bez série (0, None).
    Omluvená noc (nemoc, docs/28 §F4) sérii přeruší stejně jako noc s užitím ≥ 4 h."""
    if device_issued is None:
        return 0, None
    n, start = 0, None
    d = today - timedelta(days=1)
    while d >= device_issued and n < MAX_LOOKBACK_DAYS:
        night = nights.get(d)
        if (night is not None and (night.usage_h or 0) >= MIN_HOURS) or (excused and d in excused):
            break
        n += 1
        start = d
        d -= timedelta(days=1)
    return n, start


def stages(streak: int, patient_days: int, doctor_days: int) -> list[str]:
    """Které kroky eskalace už mají proběhnout: SMS pacientovi (patient_sms), zpráva lékaři (doctor_msg)."""
    out = []
    if streak >= patient_days:
        out.append("patient_sms")
    if streak >= doctor_days:
        out.append("doctor_msg")
    return out


def nights_cs(n: int) -> str:
    """„1 noc“, „3 noci“, „5 nocí“ (české skloňování pro texty zpráv)."""
    return f"{n} noc" if n == 1 else f"{n} noci" if 2 <= n <= 4 else f"{n} nocí"
