import os
import tempfile

# Testy nikdy nesahají na skutečný FHIR server ani na produkční DB.
os.environ.setdefault("DB_PATH", os.path.join(tempfile.mkdtemp(), "test.db"))
os.environ.setdefault("FHIR_BASE_URL", "http://127.0.0.1:9/fhir/r4")
os.environ.setdefault("API_TOKEN", "test-token")
os.environ.setdefault("FHIR_TIMEOUT_S", "0.5")
os.environ.setdefault("NOTIFY_AUTORUN", "0")
os.environ.setdefault("CALENDAR_DEMO_SEED", "0")  # testy kalendáře si termíny zakládají samy

# Čtení pacientů v testech ze syntetických bundlů (deterministické). Testy mají data i „dnešek“ pevně k 27. 11. 2026,
# nezávisle na datu ukázky v data/synthetic/bundles (to se posouvá ke dni předvedení).
_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
TEST_TODAY = "2026-11-27"
os.environ.setdefault("DATA_SOURCE", "bundles")
os.environ.setdefault("CLOCK_TODAY", TEST_TODAY)
if "BUNDLES_DIR" not in os.environ:
    import subprocess
    import sys
    _bundles = os.path.join(tempfile.gettempdir(), f"mediflow-test-bundles-{TEST_TODAY}", "bundles")
    if not os.path.isdir(_bundles) or not os.listdir(_bundles):
        subprocess.run([sys.executable, os.path.join(_ROOT, "scripts/generate_synthetic.py"),
                        "--today", TEST_TODAY, "--out", _bundles], check=True, stdout=subprocess.DEVNULL)
    os.environ["BUNDLES_DIR"] = _bundles


import pytest  # noqa: E402

from tests.fhir_fake import FakeFhir  # noqa: E402


@pytest.fixture(autouse=True, scope="module")
def _fake_fhir():
    """Pacientské záznamy (app/fhir/records.py) jdou v testech do falešného FHIR, každý modul začíná prázdný."""
    from app.fhir import records
    records.TRANSPORT = FakeFhir()
    records._last.clear()
    records.drop_cache()
    records._too_big.clear()
    yield records.TRANSPORT
    records.TRANSPORT = None


@pytest.fixture
def fhir(_fake_fhir):
    _fake_fhir.down = False
    yield _fake_fhir
    _fake_fhir.down = False

