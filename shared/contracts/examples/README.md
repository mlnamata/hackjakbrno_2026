# Ukázkové odpovědi API (kontrakt docs/04 §5)

Generuje `python3 scripts/make_examples.py` ze syntetické kohorty (`scripts/generate_synthetic.py`), takže čísla sedí s daty v IRIS. **Needitovat ručně**, po změně generátoru nebo kontraktu soubory znovu vygeneruj a commitni.

| Soubor | Endpoint | Pozn. |
|---|---|---|
| `patients.json` | `GET /patients` | všech 62 `PatientRow` |
| `patient-S001.json`, `-S002`, `-S011` | `GET /patients/{id}` | `PatientDetail`: S001 diagnostika + nový PAP, S002 4 roky CPAP, S011 přestává používat |
| `timeline-S001.json`, `-S011` | `GET /patients/{id}/timeline` | |
| `observations-S001.json` | `GET /patients/{id}/observations?code=ess-total,ahi,bmi` | |
| `pap-nightly-S002.json`, `-S011` | `GET /patients/{id}/pap/nightly?days=90` | |
| `pap-summary-S002.json`, `-S011` | `GET /patients/{id}/pap/summary?days=30` | `PapSummary` |
| `alerts.json` | `GET /alerts?status=open` | seřazeno high → low |
| `import-preview-nox-pg-S001.json` | `POST /imports` (Nox PG) | `ImportPreview`, párování dle RČ |
| `import-preview-nox-psg-S001.json` | `POST /imports` (Nox PSG titrace) | varování `tst_mismatch` (313,4 ≠ 353 min) |
| `report-S001-pg.json` | `GET /reports/{id}` | `Report` draft, sekce „Doporučení“ s `ai: true` |
| `kiosk-session.json`, `kiosk-submit-response.json` | `GET /kiosk/sessions/{token}`, `POST …/submit` | |
| `patient-app-summary-S011.json` | `GET /patient-app/{token}/summary` | |
| `analytics-overview.json` | `GET /analytics/overview` | |

Varování v příkladech počítá zjednodušená kopie pravidel docs/05 §4.4. Závazná implementace je `pi/backend/app/domain/alerts.py` (#27).
