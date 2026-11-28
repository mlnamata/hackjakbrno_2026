"""#81: demo protokol technika k titraci syntetických pacientů, idempotentně, a jeho sekce ve zprávě z titrace."""

from fastapi.testclient import TestClient

from app import store
from app.main import app
from app.seed import demo_psg
from app.services import datastore
from app.services.patient_view import code_of

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_seed_protocols_for_titrated_patients():
    titrated = sorted(pid for pid, res in datastore.snapshot().items()
                      if any(code_of(r) == "psg" for r in res.get("DiagnosticReport", [])))
    assert len(titrated) > 10
    demo_psg.seed()
    assert all(store.list_psg_protocols(pid) for pid in titrated)
    assert demo_psg.seed() == 0  # podruhé nic
    pid = titrated[-1]
    p = store.list_psg_protocols(pid)[0]["payload"]
    assert p["ventilation"]["mode"] == "CPAP" and len(p["rows"]) >= 9 and p["conclusion"]
    assert demo_psg.build(pid, p["measured_on"]) == p  # deterministické
    rep = client.post("/api/v1/reports", headers=AUTH, json={"patient_id": pid, "template": "psg-titrace"}).json()
    sec = next(s for s in rep["sections"] if s["key"] == "protokol")
    assert "Ventilace: CPAP" in sec["text"] and any(t["key"] == "noc-protokol" for t in rep["tables"])
