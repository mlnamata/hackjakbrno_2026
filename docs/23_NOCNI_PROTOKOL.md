# 23 Digitální noční protokol spánkového technika (#51)

Nahrazuje papírový „Protokol o polysomnografickém vyšetření“ a noční list po 45 minutách (str. 14–15 podkladu FN Brno).

## Použití
Detail pacienta → **Noční protokol (PSG)** (`/pacienti/<id>/protokol`). Dostupné lékaři i sestře, optimalizované pro tablet (tlačítka ≥ 44 px, tabulka se posouvá do strany).
Sekce: měření (datum, postel 1–5, přístroj, lékař, polštáře, zvednutí hlavy, typ vyšetření), tělesné míry a TK/P/TT/ESS, zapojil/uložil/odpojil (kdo, čas, komentář), noční list po 45 minutách od zhasnutí (stage W/1/2/3/R, SpO2 max/min, pozice BK/R/L/PR, chrápání, poznámka), EEG/ECG, maska, ventilace (CPAP / BiPAP / ASV), důležité informace, závěr, souhlas s audio/video záznamem, podpisy.
Pacient je jen pseudonym; jméno a RČ se nezadávají (MPI).

## API
- `POST /api/v1/patients/{pid}/psg-protocol` → `{id, stored, missing[], summary}`
- `GET /api/v1/patients/{pid}/psg-protocols`, `GET /api/v1/psg-protocols/{id}`

Uloženo v SQLite (`psg_protocols`) a jako FHIR `QuestionnaireResponse` (`{pid}-psgprot-{yyyymmdd}-NN`, questionnaire `https://somnoflow.example.org/fhir/Questionnaire/psg-protokol`, definice `shared/fhir/Questionnaire-psg-protokol.json`). Při nedostupném FHIR jde záznam do outboxu.

## Zpráva z titrace
Protokol s datem měření ±1 den od PSG doplní do `psg-titrace` sekci „protokol“ a tabulku „Noční protokol po 45 minutách“; zdroj `QuestionnaireResponse/<id>`. Nevyplněné = „údaj chybí“, nic se nedomýšlí. Klinická interpretace se nedělá, jen výčet zapsaných údajů.

## K ověření s technikem
Výklad zkratek poloh (BK = záda, R = pravý bok, L = levý bok, PR = břicho) a rozsahy hodnot (docs/21).
Test: `pi/backend/tests/test_psg_protocol.py`, E2E `tests/e2e/specs/10-nocni-protokol.spec.ts`.

## Demo data (#81)
V demu má každý syntetický pacient s titrací (DiagnosticReport `psg`) vyplněný protokol k té noci, takže zpráva `psg-titrace` obsahuje sekci „Protokol spánkového technika“. Protokoly zakládá backend při startu (`app/seed/demo_psg.py`, jen pacientům bez protokolu, deterministicky, jen syntetické hodnoty) spolu s kalendářem. Vypnutí `CALENDAR_DEMO_SEED=0`. Test: `tests/test_demo_psg.py`.
