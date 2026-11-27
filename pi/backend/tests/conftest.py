import os
import tempfile

# Testy nikdy nesahají na skutečný FHIR server ani na produkční DB.
os.environ.setdefault("DB_PATH", os.path.join(tempfile.mkdtemp(), "test.db"))
os.environ.setdefault("FHIR_BASE_URL", "http://127.0.0.1:9/fhir/r4")
os.environ.setdefault("API_TOKEN", "test-token")
os.environ.setdefault("FHIR_TIMEOUT_S", "0.5")
