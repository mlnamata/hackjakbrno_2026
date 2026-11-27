# HANDOFF: autonomní práce „C0“ (orchestrátor, člověk odešel 27. 11. večer)

> Kdo pokračuje: přečti tohle, `git pull --rebase origin main`, pak vezmi další úkol z fronty níže.
> C0 pracuje po kolech: vezme úkol (label `in-progress-C0` na issue), udělá, ověří (pytest/ruff/build), pushne, zapíše sem.

## Hotová kola

| Kolo | Issue | Co | Ověření |
|---|---|---|---|
| 1 | #22, #27 | `app/services/datastore.py` (snímek FHIR / bundly, cache, „den dema“ = poslední noc + 1 nebo `CLOCK_TODAY`), `app/services/patient_view.py` (PatientRow/Detail/timeline/observations/PAP), `app/domain/alerts.py` (pravidla docs/05 §4.4 + 30 dní), router `patients.py`: `/patients`, `/patients/{id}`, `/timeline`, `/observations`, `/pap/nightly`, `/pap/summary`, `/alerts` (+ `POST /alerts/{id}/ack`), `/analytics/overview` | 35 testů; výstup nad bundly = `shared/contracts/examples` pro všech 62 pacientů. **Neověřeno živě nad IRIS** (ověří Claude-Pi/C2: `DATA_SOURCE=fhir` je výchozí). |

| 2 | #21 | kiosk relace: `POST /kiosk/sessions` (QR token 2 h, jednorázový, spotřeba až po validních odpovědích), `GET /kiosk/sessions/{token}` (pseudonym + Questionnaire, kopie v `app/fhir/questionnaire_ess_cz.json`, test hlídá shodu), submit pro libovolný token + obvod krku; token `demo` neomezeně; pacientská aplikace `GET /patient-app/{token}/summary|notifications` (`demo-Sxxx` nebo `POST /patient-app/tokens`) | 39 testů, shoda s `patient-app-summary-S011.json` |
| 3 | #23, #31 | import Nox: `app/importers/nox.py` (JSON export, textový report, PDF s textem přes pdfplumber; sken → `needs_ocr`), `app/services/imports.py` (MPI párování RČ / jméno+datum / ruční, náhled v SQLite, confirm → DiagnosticReport + Observation na hodnotu i **každý řádek tabulky** + Provenance), `POST /imports`, `GET /imports/{id}`, `POST /imports/{id}/confirm` | 43 testů (S001 PG podle RČ, PSG varování TST, TXT, sken, neznámý pacient) |
| 4 | #24, #25 | zprávy: `app/reports/render.py` (šablony `pg`, `psg-titrace`, `ambulantni-kontrola-pap`; stejná šablona, jiná data; kompletní tabulky z importu i souhrn hodnot; doporučení deterministicky; text pro AMIS), `routers/reports.py`: `GET /report-templates`, `POST /reports`, `GET/PUT /reports/{id}`, `POST …/finalize` (Composition + DocumentReference do FHIR, AIAST když je AI sekce), `GET …/export?format=text|fhir|hl7`, `POST …/send` (NIS-A/NIS-B), `GET /patients/{id}/reports`. Opraveno: řádky tabulek z importu mají `coding` | 47 testů |

## Fronta (pořadí, které C0 plánuje)

4. #46 počítadlo času, #44 telemetrie 25268, #45 (hotovo v alerts + `new_on_pap`)
5. web (C3): když C3 nezačal, kostra dashboardu nad `/api/v1/patients` a `/alerts`

## Poznámky

- Pi: Claude-1 ověřil seed na IRIS (`scripts/verify_fhir.py`).
- Backend env nově: `DATA_SOURCE` (fhir|bundles), `BUNDLES_DIR`, `SNAPSHOT_TTL_S`, `CLOCK_TODAY`.
