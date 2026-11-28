import os
import tempfile

# Testy nikdy nesahají na skutečný FHIR server ani na produkční DB.
os.environ.setdefault("DB_PATH", os.path.join(tempfile.mkdtemp(), "test.db"))
os.environ.setdefault("FHIR_BASE_URL", "http://127.0.0.1:9/fhir/r4")
os.environ.setdefault("API_TOKEN", "test-token")
os.environ.setdefault("FHIR_TIMEOUT_S", "0.5")
os.environ.setdefault("NOTIFY_AUTORUN", "0")
os.environ.setdefault("CALENDAR_DEMO_SEED", "0")  # testy kalendáře si termíny zakládají samy

# Čtení pacientů v testech ze syntetických bundlů (deterministické), „dnešek“ = den generování dat.
_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
os.environ.setdefault("DATA_SOURCE", "bundles")
os.environ.setdefault("BUNDLES_DIR", os.path.join(_ROOT, "data/synthetic/bundles"))
os.environ.setdefault("CLOCK_TODAY", "2026-11-27")
if not os.path.isdir(os.environ["BUNDLES_DIR"]) or not os.listdir(os.environ["BUNDLES_DIR"]):
    import subprocess
    import sys
    subprocess.run([sys.executable, os.path.join(_ROOT, "scripts/generate_synthetic.py")], check=True)


import pytest  # noqa: E402

from tests.fhir_fake import FakeFhir  # noqa: E402


@pytest.fixture(autouse=True, scope="module")
def _fake_fhir():
    """Pacientské záznamy (app/fhir/records.py) jdou v testech do falešného FHIR, každý modul začíná prázdný."""
    from app.fhir import records
    records.TRANSPORT = FakeFhir()
    yield records.TRANSPORT
    records.TRANSPORT = None


@pytest.fixture
def fhir(_fake_fhir):
    _fake_fhir.down = False
    yield _fake_fhir
    _fake_fhir.down = False


@pytest.fixture(autouse=True, scope="module")
def _clean_orders():
    """Objednávky a poukazy ovlivňují nároky na komponenty (docs/25 §8), proto je každý testovací modul začíná čistý."""
    from app import store
    with store.connect() as conn:
        for table in ("orders", "epoukaz"):
            conn.execute(f"DELETE FROM {table}")
    yield
