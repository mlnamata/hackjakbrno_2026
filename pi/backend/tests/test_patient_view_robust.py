"""PatientView nesmí spadnout na Observation bez času (kopie hodnot z finalizované zprávy, cizí systémy)."""

from datetime import date

from app.services import datastore
from app.services.patient_view import PatientView


def test_detail_ignores_untimed_report_copies():
    res = datastore.snapshot()["S001"]
    copy = {"resourceType": "Observation", "id": "S001-rep-20261127-01-obs4", "status": "final",
            "code": {"coding": [{"code": "ess-total"}]}, "subject": {"reference": "Patient/S001"},
            "valueQuantity": {"value": 8, "unit": "{score}"}}  # tvar z nis_b build_bundle: bez effectiveDateTime
    v = PatientView({**res, "Observation": res["Observation"] + [copy]}, date(2026, 11, 27))
    d = v.detail()
    assert d["ess_last"] == 8 and d["anthropometry"]["height_cm"] == 158
    assert v.timeline() and v.observations()["ess-total"]
