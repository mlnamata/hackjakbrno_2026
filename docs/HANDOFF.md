# HANDOFF: autonomní práce „C0“ (orchestrátor, člověk odešel 27. 11. večer)

> Kdo pokračuje: přečti tohle, `git pull --rebase origin main`, pak vezmi další úkol z fronty níže.
> C0 pracuje po kolech: vezme úkol (label `in-progress-C0` na issue), udělá, ověří (pytest/ruff/build), pushne, zapíše sem.

## Hotová kola

| Kolo | Issue | Co | Ověření |
|---|---|---|---|
| 1 | #22, #27 | `app/services/datastore.py` (snímek FHIR / bundly, cache, „den dema“ = poslední noc + 1 nebo `CLOCK_TODAY`), `app/services/patient_view.py` (PatientRow/Detail/timeline/observations/PAP), `app/domain/alerts.py` (pravidla docs/05 §4.4 + 30 dní), router `patients.py`: `/patients`, `/patients/{id}`, `/timeline`, `/observations`, `/pap/nightly`, `/pap/summary`, `/alerts` (+ `POST /alerts/{id}/ack`), `/analytics/overview` | 35 testů; výstup nad bundly = `shared/contracts/examples` pro všech 62 pacientů. **Neověřeno živě nad IRIS** (ověří Claude-Pi/C2: `DATA_SOURCE=fhir` je výchozí). |

## Fronta (pořadí, které C0 plánuje)

1. #21 kiosk relace (QR token) + `/patient-app/{token}/summary`
2. #23 + #31 import Nox (export i textové PDF) → ImportPreview → confirm do FHIR
3. #24 + #25 šablony zpráv + reports API + odeslání do NIS
4. #46 počítadlo času, #44 telemetrie 25268, #45 (hotovo v alerts + `new_on_pap`)
5. web (C3): když C3 nezačal, kostra dashboardu nad `/api/v1/patients` a `/alerts`

## Poznámky

- Pi: Claude-1 ověřil seed na IRIS (`scripts/verify_fhir.py`).
- Backend env nově: `DATA_SOURCE` (fhir|bundles), `BUNDLES_DIR`, `SNAPSHOT_TTL_S`, `CLOCK_TODAY`.
