"""Kódy a URI. Jediný zdroj pravdy je docs/05_FHIR_MODEL.md – změny dělej nejdřív tam."""

BASE = "https://somnoflow.example.org/fhir"
RCIS = "https://ncez.mzcr.cz/fhir/sid/rcis"  # rodné číslo (identifikátor pacienta v MPI)
SID_PSEUDONYM = f"{BASE}/sid/pseudonym"
CS_SLEEP = f"{BASE}/CodeSystem/sleep-metric"
CS_ESS_INTERP = f"{BASE}/CodeSystem/ess-interpretation"
CS_OSA_SEVERITY = f"{BASE}/CodeSystem/osa-severity"
CS_ALERT = f"{BASE}/CodeSystem/alert"
EXT_ALERT_SEVERITY = f"{BASE}/StructureDefinition/alert-severity"
EXT_ALERT_EVIDENCE = f"{BASE}/StructureDefinition/alert-evidence"
EXT_ALERT_ACK = f"{BASE}/StructureDefinition/alert-acknowledged"
Q_ESS = f"{BASE}/Questionnaire/ess-cz"
Q_ESS_VERSION = "1.0"

LOINC = "http://loinc.org"
UCUM = "http://unitsofmeasure.org"
ICD10 = "http://hl7.org/fhir/sid/icd-10"
OBS_CAT = "http://terminology.hl7.org/CodeSystem/observation-category"
V3_OBS_VALUE = "http://terminology.hl7.org/CodeSystem/v3-ObservationValue"  # AIAST = AI asistovaný obsah

# (system, code, display) – LOINC jen tam, kde je kód ověřený; jinak lokální kód (viz docs/05 §3).
HEIGHT = (LOINC, "8302-2", "Body height")
WEIGHT = (LOINC, "29463-7", "Body weight")
BMI = (LOINC, "39156-5", "Body mass index (BMI) [Ratio]")
ESS_TOTAL = (CS_SLEEP, "ess-total", "Epworthská škála spavosti – celkové skóre")
BP_PANEL = (LOINC, "85354-9", "Blood pressure panel with all children optional")
BP_SYS = (LOINC, "8480-6", "Systolic blood pressure")
BP_DIA = (LOINC, "8462-4", "Diastolic blood pressure")
HEART_RATE = (LOINC, "8867-4", "Heart rate")

# Lokální kód → přesně odpovídající LOINC (2. coding vedle lokálního). Ověřeno 27. 11. 2026, docs/05 §3.
LOINC_ALIAS = {
    "odi": (LOINC, "90567-9", "Oxygen desaturation index"),
    "rdi": (LOINC, "90566-1", "Respiratory disturbance index"),
    "neck-circ": (LOINC, "56074-8", "Circumference Neck"),
    "waist-circ": (LOINC, "8280-0", "Waist Circumference at umbilicus by Tape measure"),
}


def coding(t: tuple[str, str, str]) -> dict:
    system, code, display = t
    return {"system": system, "code": code, "display": display}
