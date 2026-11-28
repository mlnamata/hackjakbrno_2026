from fastapi.testclient import TestClient

from app import store
from app.main import app
from app.seed import demo_calendar, demo_state

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}


def test_seed_fills_operational_data_once():
    demo_calendar.seed()
    counts = demo_state.seed()
    for key in ("contacts", "prescriptions", "component_requests", "threads", "notes", "diary"):
        assert counts.get(key, 0) > 0, key
    assert demo_state.seed() == {}  # podruhé nic
    # fiktivní čísla z nepřiděleného rozsahu
    phones = [store.get_contact(p) for p in ("S011", "S012", "S013", "S014", "S015")]
    assert all(c["phone"].startswith("+420999") for c in phones if c)
    # portál nabízí podle posledních předpisů, personál vidí žádosti ve všech stavech
    comps = client.get("/api/v1/patient-app/demo-S011/components", headers=AUTH).json()["components"]
    assert next(c for c in comps if c["code"] == "filtry")["last"] is not None
    every = client.get("/api/v1/component-requests", headers=AUTH, params={"status": "all"}).json()
    assert {"open", "ready", "done", "rejected"} <= {r["status"] for r in every}
