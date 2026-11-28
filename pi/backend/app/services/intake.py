"""Příjem pacienta z NIS podle rodného čísla (#50, docs/06 §1).

Sestra zadá RČ → aktivní konektor NIS (NIS-A přes HL7 v2 QRY^A19, NIS-B přes FHIR search) vrátí demografii →
MPI zjistí, jestli pacient už existuje → jinak se založí `Patient` s novým pseudonymem S###. Rodné číslo a jméno
zůstávají jen v MPI (FHIR identifikátor a name), do UI jde maska (iniciály, rok narození, pojišťovna).
"""

from __future__ import annotations

import hashlib
from datetime import date

import httpx

from app import store
from app.connectors import registry
from app.domain import mpi
from app.fhir import codes as c
from app.fhir.client import FhirClient, FhirError
from app.services import datastore, imports


class IntakeError(Exception):
    def __init__(self, code: str, status: int):
        super().__init__(code)
        self.code, self.status = code, status


def _rc_hash(rc: str) -> str:
    return hashlib.sha256(f"somnoflow-rc:{rc}".encode()).hexdigest()


def _next_pseudonym(existing: set[str]) -> str:
    nums = [int(p[1:]) for p in existing if p.startswith("S") and p[1:].isdigit()]
    return f"S{max(nums, default=0) + 1:03d}"


def _age(birth: str, today: date) -> int:
    b = date.fromisoformat(birth)
    return today.year - b.year - ((today.month, today.day) < (b.month, b.day))


def _display(pid: str, sex: str, birth: str, today: date) -> str:
    return f"{pid} · {'žena' if sex == 'female' else 'muž'} · {_age(birth, today)} let"


def _mask_exchange(text: str, demo) -> str:
    """Ukázka výměny s NIS pro UI bez osobních údajů: jméno jen první písmeno, RČ jen datumová část."""
    out = text.replace(demo.rc, f"{demo.rc[:6]}****")
    for word in {demo.family, demo.given, *demo.given.split()}:
        if word:
            out = out.replace(word, f"{word[0]}***")
    return out


def intake(rc_raw: str) -> dict:
    rc = mpi.normalize_rc(rc_raw)
    if not rc or mpi.rc_status(rc) == "invalid":
        raise IntakeError("invalid_rc", 422)
    conn = registry.get()
    demo = conn.fetch_patient(rc)
    if demo is None:
        raise IntakeError("not_in_nis", 404)

    data = datastore.snapshot()
    today = datastore.demo_today(data)
    known = imports.known_identities()
    who = mpi.Identity(rc=rc, name=f"{demo.family} {demo.given}", birth_date=date.fromisoformat(demo.birth_date))
    m = mpi.match(who, known)
    masked = {"initials": f"{demo.given[:1]}. {demo.family[:1]}.", "birth_year": int(demo.birth_date[:4]),
              "sex": demo.sex, "insurer": demo.insurer}
    base = {"source": conn.id, "masked": masked, "exchange": _mask_exchange(demo.exchange, demo),
            "conflicts": m.conflicts}
    if m.patient_id:
        return {"status": "existing", "patient_id": m.patient_id,
                "display": _display(m.patient_id, demo.sex, demo.birth_date, today), "stored": "none", **base}
    if m.method == "manual":
        raise IntakeError("manual_review_needed", 409)

    prev = store.get_intake(_rc_hash(rc))  # už jednou založen (např. FHIR zatím nedostupný, záznam čeká v outboxu)
    if prev:
        return {"status": "existing", "patient_id": prev["patient_id"],
                "display": _display(prev["patient_id"], demo.sex, demo.birth_date, today), "stored": "none", **base}

    pid = _next_pseudonym(set(data) | set(store.intake_patient_ids()))
    patient = {
        "resourceType": "Patient", "id": pid,
        "meta": {"tag": [{"system": f"{c.BASE}/tag", "code": f"intake-{conn.id}"}]},
        "identifier": [{"system": f"{c.BASE}/sid/pseudonym", "value": pid}, {"system": c.RCIS, "value": rc}],
        "gender": demo.sex, "birthDate": demo.birth_date, "name": [{"family": demo.family, "given": [demo.given]}],
    }
    client = FhirClient()
    stored = "fhir"
    try:
        client.transaction([{**patient}])
        datastore.invalidate()
    except (FhirError, httpx.HTTPError) as e:  # FHIR nedostupný: záznam se dosype z outboxu
        store.add_outbox("fhir-transaction", [patient], error=str(e)[:500])
        stored = "outbox"
    finally:
        client.close()
    store.add_intake(_rc_hash(rc), pid, conn.id)
    return {"status": "created", "patient_id": pid, "display": _display(pid, demo.sex, demo.birth_date, today),
            "stored": stored, **base}
