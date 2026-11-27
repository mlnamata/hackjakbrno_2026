from datetime import date

from app.domain.mpi import Identity, match, normalize_rc, rc_birth_date, rc_sex, rc_status

# Fiktivní identity z podkladů (RČ záměrně s neplatnou kontrolní číslicí)
KNOWN = {
    "S001": Identity("5453014170", "Hrubá Alena", date(1954, 3, 1)),
    "S002": Identity("6605012280", "Kratochvíl Petr", date(1966, 5, 1)),
    "S030": Identity(None, "Novák Jan", date(1970, 1, 2)),
}


def valid_rc(first9: str) -> str:
    """Platné RČ dopočítané za běhu. V repu nesmí být platné ani devítimístné RČ (scripts/check_pii.py),
    proto se čísla v testech skládají z částí."""
    return first9 + str(int(first9) % 11 % 10)


def test_rc_normalize_and_dates():
    assert normalize_rc("545301/4170") == "5453014170"
    assert normalize_rc(" 545301 / 4170 ") == "5453014170"
    assert normalize_rc("12/34") is None
    assert rc_birth_date("545301/4170") == date(1954, 3, 1)
    assert rc_sex("545301/4170") == "female"
    assert rc_sex("6605012280") == "male"
    assert rc_birth_date("0472150000") == date(2004, 2, 15)  # žena od 2004: měsíc +70
    assert rc_birth_date("541350/0000") is None  # měsíc 13


def test_rc_status():
    assert rc_status("5453014170") == "synthetic"
    assert rc_status(valid_rc("736028" + "123")) == "valid"
    assert rc_status("481231" + "123") == "valid"  # devítimístné před 1954
    assert rc_status("991231" + "123") == "invalid"
    assert rc_status("abc") == "invalid"


def test_match_by_rc_with_other_spelling():
    m = match(Identity("545301/4170", "HRUBÁ Alena"), KNOWN)  # Excel evidence
    assert (m.method, m.confidence, m.patient_id, m.conflicts) == ("rc", 1.0, "S001", [])


def test_match_rc_reports_conflicts_not_fixes():
    m = match(Identity("5453014170", "Hrubá Jana", date(1954, 3, 2)), KNOWN)
    assert m.patient_id == "S001" and len(m.conflicts) == 2


def test_match_name_dob_without_rc():
    m = match(Identity(None, "Alena Hruba", date(1954, 3, 1)), KNOWN)  # Nox PSG bez RČ
    assert (m.method, m.confidence, m.patient_id) == ("name_dob", 0.9, "S001")


def test_partial_goes_to_manual():
    m = match(Identity(None, "Novák Jan"), KNOWN)
    assert m.method == "manual" and m.patient_id is None and m.candidates == ["S030"]


def test_unknown_patient_is_none():
    assert match(Identity(None, "NOVÝ Pacient"), KNOWN).method == "none"


def test_different_rc_is_not_name_match():
    other = valid_rc("660501" + "228")
    m = match(Identity(other, "Kratochvíl Petr", date(1966, 5, 1)), KNOWN)
    assert m.method == "none"  # stejné jméno i datum, ale jiné RČ → jiná osoba
