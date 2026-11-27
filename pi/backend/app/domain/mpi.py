"""MPI: identifikace a sjednocení pacienta z více zdrojů (REDCap, Excel, Nox, cloud PAP, NIS). docs/05 §6.

1. RČ (normalizace, validace data a mod 11) → shoda = stejný pacient (jistota 1,0).
2. Bez RČ: jméno + příjmení + datum narození (bez diakritiky, na pořadí a velikosti písmen nezáleží) → 0,9.
3. Jen část údajů nebo víc kandidátů → ruční potvrzení v UI, nikdy automaticky.
Rozdíly mezi zdrojem a záznamem (jméno, datum narození) se vrací v `conflicts`, nic se neopravuje.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date


@dataclass(frozen=True)
class Identity:
    rc: str | None = None
    name: str | None = None  # „Příjmení Jméno“ v libovolném pořadí / zápisu
    birth_date: date | None = None


@dataclass
class Match:
    method: str  # rc | name_dob | manual | none
    confidence: float
    patient_id: str | None = None
    candidates: list[str] = field(default_factory=list)
    conflicts: list[str] = field(default_factory=list)


def normalize_rc(value: str | None) -> str | None:
    if not value:
        return None
    digits = re.sub(r"[\s/]", "", value)
    return digits if digits.isdigit() and len(digits) in (9, 10) else None


def rc_birth_date(rc: str | None) -> date | None:
    """Datum narození z RČ (ženy +50 k měsíci, od 2004 i +20/+70). None, když není platné datum."""
    rc = normalize_rc(rc)
    if not rc:
        return None
    yy, mm, dd = int(rc[:2]), int(rc[2:4]), int(rc[4:6])
    for offset in (70, 50, 20, 0):
        if mm > offset:
            mm -= offset
            break
    year = 1900 + yy if len(rc) == 9 or yy >= 54 else 2000 + yy
    try:
        return date(year, mm, dd)
    except ValueError:
        return None


def rc_sex(rc: str | None) -> str | None:
    rc = normalize_rc(rc)
    if not rc or not rc_birth_date(rc):
        return None
    return "female" if int(rc[2:4]) > 50 else "male"


def rc_status(rc: str | None) -> str:
    """valid | synthetic (formát a datum sedí, kontrolní číslice ne: naše fiktivní RČ) | invalid."""
    rc = normalize_rc(rc)
    if not rc or not rc_birth_date(rc):
        return "invalid"
    if len(rc) == 9:  # před rokem 1954 bez kontrolní číslice
        return "valid" if int(rc[:2]) < 54 else "invalid"
    ok = int(rc) % 11 == 0 or (int(rc[:9]) % 11 == 10 and rc[9] == "0")
    return "valid" if ok else "synthetic"


def name_key(name: str | None) -> str | None:
    if not name:
        return None
    ascii_ = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    tokens = sorted(t for t in re.split(r"[^a-z]+", ascii_) if t)
    return " ".join(tokens) or None


def _dob(i: Identity) -> date | None:
    return i.birth_date or rc_birth_date(i.rc)


def _conflicts(src: Identity, known: Identity) -> list[str]:
    out = []
    if name_key(src.name) and name_key(known.name) and name_key(src.name) != name_key(known.name):
        out.append(f"jméno: zdroj „{src.name}“, záznam „{known.name}“")
    if _dob(src) and _dob(known) and _dob(src) != _dob(known):
        out.append(f"datum narození: zdroj {_dob(src)}, záznam {_dob(known)}")
    return out


def match(incoming: Identity, known: dict[str, Identity]) -> Match:
    """Najde pacienta `incoming` mezi `known` ({patient_id: Identity}). Neplatné RČ se ignoruje."""
    rc = normalize_rc(incoming.rc) if rc_status(incoming.rc) != "invalid" else None
    if rc:
        hits = [pid for pid, k in known.items() if normalize_rc(k.rc) == rc]
        if len(hits) == 1:
            return Match("rc", 1.0, hits[0], hits, _conflicts(incoming, known[hits[0]]))
        if len(hits) > 1:
            return Match("manual", 0.5, None, hits, ["stejné RČ u více záznamů"])
    # kandidáti bez RČ: záznam s jiným platným RČ je jiná osoba
    pool = {pid: k for pid, k in known.items() if not (rc and normalize_rc(k.rc))}
    nk, dob = name_key(incoming.name), _dob(incoming)
    if nk and dob:
        hits = [pid for pid, k in pool.items() if name_key(k.name) == nk and _dob(k) == dob]
        if len(hits) == 1:
            return Match("name_dob", 0.9, hits[0], hits)
        if hits:
            return Match("manual", 0.5, None, hits, ["více pacientů se stejným jménem a datem narození"])
    partial = [pid for pid, k in pool.items()
               if (nk and name_key(k.name) == nk) or (dob and _dob(k) == dob and nk and name_key(k.name)
                                                      and set(nk.split()) & set(name_key(k.name).split()))]
    if partial:
        return Match("manual", 0.5, None, partial, ["shoda jen části údajů, potvrďte ručně"])
    return Match("none", 0.0)
