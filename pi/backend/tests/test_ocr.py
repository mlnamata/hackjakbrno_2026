"""#31: sken PDF → OCR → náhled. V CI není tesseract, proto se OCR nahrazuje uloženým výstupem tesseractu
(tests/fixtures/ocr_*.txt, skutečný výstup ze skenů data/zadani/*.pdf); PDF i parsování jsou skutečné."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.importers import ocr
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer test-token"}
ROOT = Path(__file__).resolve().parents[3]
FIX = Path(__file__).parent / "fixtures"


def fixture(name: str) -> str:
    return (FIX / name).read_text(encoding="utf-8")


def test_parse_pg_from_ocr_text():
    r = ocr.parse_pg(fixture("ocr_s001_pg_report.txt"))
    assert r["values"] == {"ahi": 38.8, "odi": 34.6, "si_pct": 23.2, "spo2_mean_pct": 91.7, "spo2_min_pct": 69.0,
                           "t90_pct": 17.8, "height_cm": 158.0, "weight_kg": 72.0}
    assert r["identity"]["rc"] and r["recording_date"] == "2026-10-29"


def test_parse_prisma_from_ocr_text():
    r = ocr.parse_prisma(fixture("ocr_s002_prisma.txt"))
    assert r["summary"]["pct_ge4h"] == 80.0 and r["summary"]["avg_usage_h_all"] == 5.78
    assert r["summary"]["pressure_median_cmh2o"] == 7.1  # 7 hPa → cm H2O
    assert r["identity"]["birth_date"] == "1966-05-01" and r["device"]["serial"] == "26171288"


def upload(name: str, path: Path, kind: str) -> dict:
    r = client.post("/api/v1/imports", headers=AUTH, files={"file": (name, path.read_bytes())}, data={"kind": kind})
    assert r.status_code == 200, r.text
    return r.json()


def test_scanned_pg_pdf_matches_s001_by_rc(monkeypatch):
    monkeypatch.setattr(ocr, "pdf_text", lambda data, **kw: fixture("ocr_s001_pg_report.txt"))
    p = upload("diagnostika.pdf", ROOT / "data/zadani/02_Diagnostika_pacienta_zpravy_a_reporty_FIKTIVNI_IDENTITA.pdf",
               "nox")
    assert p["patient_id"] == "S001" and p["match"]["method"] == "rc" and p["source"]["extraction"] == "ocr"
    assert p["values"]["ahi"] == 38.8 and any(w["code"] == "ocr_review" for w in p["warnings"])


def test_scanned_prisma_pdf_gives_80_pct(monkeypatch):
    monkeypatch.setattr(ocr, "pdf_text", lambda data, **kw: fixture("ocr_s002_prisma.txt"))
    p = upload("kontrola.pdf", ROOT / "data/zadani/03_Kontrola_pacienta_report_z_cloudu_a_zprava_FIKTIVNI_IDENTITA.pdf",
               "prismacloud")
    assert p["patient_id"] == "S002" and p["pap_summary"]["pct_ge4h"] == 80.0
    assert p["pap_summary"]["vzp_code"]["code"] == "99979" and p["nights"] == []
    r = client.post(f"/api/v1/imports/{p['id']}/confirm", headers=AUTH, json={}).json()
    assert r["fhir_ids"][0] == "Observation/S002-papsum-20261115"  # jen souhrn, žádné noci


def test_without_tesseract_scan_stays_needs_ocr(monkeypatch):
    monkeypatch.setattr(ocr, "available", lambda: False)
    p = upload("diagnostika.pdf", ROOT / "data/zadani/02_Diagnostika_pacienta_zpravy_a_reporty_FIKTIVNI_IDENTITA.pdf",
               "nox")
    assert p["status"] == "needs_ocr"


def test_rc_majority_vote_beats_single_ocr_error():
    assert ocr.rc("Pacient (545301/4179)\nHRUBÁ 545301/4170\n545301/4170") == "545301/4170"


def test_report_without_conclusion_omits_field(monkeypatch):
    from app import store
    from app.services import imports

    monkeypatch.setattr(ocr, "pdf_text", lambda data, **kw: fixture("ocr_s001_pg_report.txt"))
    p = upload("diagnostika.pdf", ROOT / "data/zadani/02_Diagnostika_pacienta_zpravy_a_reporty_FIKTIVNI_IDENTITA.pdf",
               "nox")
    rep = next(r for r in imports.fhir_resources(store.get_import(p["id"]), "test")
               if r["resourceType"] == "DiagnosticReport")
    assert "conclusion" not in rep  # null by IRIS odmítl
