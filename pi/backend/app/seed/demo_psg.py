"""Demo noční protokoly spánkového technika (#81) k noci titrace syntetických pacientů na PAP.

Protokol se zapisuje na tabletu (routers/psg.py), generátor FHIR dat ho proto nemá. V demu ho založíme při startu,
aby zpráva z titrace (`psg-titrace`) měla sekci „Protokol spánkového technika“. Jen syntetické hodnoty,
deterministicky podle pacienta, idempotentně (pacient s protokolem se přeskočí).
"""

from __future__ import annotations

import random
from datetime import datetime, timedelta

import httpx

from app import store
from app.domain.psg_protocol import PsgProtocol
from app.fhir.client import FhirClient, FhirError
from app.fhir.psg_protocol import build_response
from app.services import datastore
from app.services.patient_view import code_of

STAGES = ["W", "1", "2", "2", "3", "2", "R", "2", "3", "R", "2", "R"]  # hrubý průběh noci po 45 min


def build(pid: str, day: str) -> dict:
    """Vyplněný protokol titrace pro pacienta a noc `day` (YYYY-MM-DD). Vrací payload ve tvaru PsgProtocol."""
    rng = random.Random(f"psg-{pid}-{day}")
    lights = rng.choice(["21:45", "22:00", "22:15", "22:30"])
    t = datetime.strptime(lights, "%H:%M") + timedelta(minutes=45)
    pressure = rng.choice([7, 7.5, 8, 8.5, 9, 9.5, 10, 11])
    rows = []
    for i, stage in enumerate(STAGES[: rng.randint(9, 11)]):
        lo = rng.randint(88, 95)
        rows.append({"time": t.strftime("%H:%M"), "stage": stage, "spo2_max": min(99, lo + rng.randint(2, 5)),
                     "spo2_min": lo, "position": rng.choice(["BK", "BK", "R", "L"]),
                     "snoring": i < 2 and rng.random() < 0.5,
                     "note": f"tlak zvýšen na {pressure} cm H2O" if i == 2 else None})
        t += timedelta(minutes=45)
    mask = rng.choice(["nasal", "nasal", "FF"])
    payload = {
        "measured_on": day, "exam": "titrace", "bed": rng.randint(1, 5), "device": "Nox",
        "pillows": rng.choice([1, 2]), "head_raised": False,
        "bp": f"{rng.randint(118, 152)}/{rng.randint(70, 92)}", "pulse": rng.randint(58, 84),
        "temp_c": rng.choice([36.4, 36.5, 36.6, 36.7]), "av_consent": True, "lights_out": lights,
        "connected": {"by": "technik A. K.", "time": "20:30"}, "saved": {"by": "technik A. K.", "time": "05:40"},
        "disconnected": {"by": "technik A. K.", "time": "05:45"}, "rows": rows,
        "mask_type": mask, "mask_model": "AirFit N20" if mask == "nasal" else "AirFit F20",
        "mask_size": rng.choice(["S", "M", "L"]),
        "ventilation": {"mode": "CPAP", "cpap_pressure": pressure, "epr": rng.choice([0, 1, 2])},
        "conclusion": "Titrace bez komplikací, maska těsní, pacient spal na terapii klidně.",
        "patient_signed": True, "nurse_signed_by": "technik A. K.",
    }
    return PsgProtocol(**payload).model_dump(mode="json")  # validace stejná jako z tabletu


def seed() -> int:
    """Založí protokol k poslední titraci (DiagnosticReport psg) pacientům, kteří žádný protokol nemají. Vrací počet."""
    data = datastore.snapshot()
    resources = []
    for pid, res in sorted(data.items()):
        reps = sorted((r for r in res.get("DiagnosticReport", [])
                       if r.get("effectiveDateTime") and code_of(r) == "psg"),
                      key=lambda r: r["effectiveDateTime"])
        if not reps or store.list_psg_protocols(pid):
            continue
        p = build(pid, reps[-1]["effectiveDateTime"][:10])
        resources.append(build_response(pid, store.add_psg_protocol(pid, p["measured_on"], p), p))
    if resources:  # jedna transakce místo invalidace dat po každém pacientovi
        client = FhirClient()
        try:
            client.transaction(resources)
            datastore.invalidate()
        except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný → outbox, aplikace čte protokol z DB
            store.add_outbox("fhir-transaction", resources, error=str(e)[:500])
        finally:
            client.close()
    return len(resources)
