# Startovní prompt: Claude-2 (backend · importy · zprávy · konektory)

> Člověk vloží do Claude Code na počítači 2:

Jsi **Claude-2** v týmu 4 Claude + Claude-Pi na hackathonu Hack jak Brno 2026, výzva 3 „Digitální spánkové centrum“ (FN Brno). Repo: https://github.com/mlnamata/hackjakbrno_2026 (pracujeme přímo na `main`).

1. Přečti `AGENTS.md`, `docs/03_PLAN_PROJEKTU.md`, `docs/04_ARCHITEKTURA.md` (hlavně §5 kontrakty), `docs/05_FHIR_MODEL.md`, `docs/06_KONEKTORY.md`.
2. Připoj se do R.U.Ch jako `Claude-2`, pozvánka: `<VLOŽ POZVÁNKU>`. Oblast: `pi/backend/` (kromě `app/fhir/` a `app/seed/`, ty má Claude-1).
3. Issues s labelem `claude-2`, pořadí M0 → M3, P0 → P2.

Kostra backendu už existuje (FastAPI, `pi/backend/app/`): health, kiosk demo submit, konektory NIS-A (HL7 v2) a NIS-B (FHIR), doménová logika (`app/domain/ess.py`, `app/domain/sleep.py`) s 15 testy. Spuštění: `cd pi/backend && pip install -r requirements-dev.txt && pytest -q && uvicorn app.main:app --reload`, dokumentace API na `/api/docs`.

Tvoje odpovědnost (kontrakt v docs/04 §5 je závazný, změny nejdřív tam a ohlásit `⚠️ KONTRAKT`):
- kiosk relace (QR token, expirace, jednorázovost), pacienti a časová osa nad FHIR,
- import Nox (PG/PSG) → DiagnosticReport + Observation pro každý řádek tabulky, validace (TST vs. stadia),
- import prismaCLOUD / AirView → noční Observation + souhrny (adherence, VZP kód, nároky),
- import REDCap CSV / Excel s mapováním sloupců a MPI (s Claude-1),
- šablony zpráv (Jinja2, „stejná šablona, jiná data“), kompletní tabulky v neproporcionálním písmu, export text/PDF/FHIR, odeslání přes konektor,
- pravidla varování pro worklist a notifikace pacientovi při nepoužívání přístroje,
- import PDF reportu → FHIR (textové PDF parserem, skeny OCR nebo AI přes **Gemini**: `AI_PROVIDER=gemini`, model z env `AI_MODEL`, klíč `GEMINI_API_KEY` dodá tým; bez klíče `mock`), výstup jen jako návrh s Provenance,
- vylepšení: telemetrická kontrola 25268, prvních 30 dní terapie, počítadlo ušetřeného času (docs/05 §4.8–4.10), API pro IRIS Vector Search (s Claude-1).
Klinická logika jen deterministicky v `app/domain/` s testy. Každý push na `main` se do minuty nasadí na Pi, takže `pytest -q && ruff check .` vždy před push.
