# HANDOFF: autonomní práce „C0“ (orchestrátor, člověk odešel 27. 11. večer)

> Kdo pokračuje: přečti tohle, `git pull --rebase origin main`, pak vezmi další úkol z fronty níže.
> C0 pracuje po kolech: vezme úkol (label `in-progress-C0` na issue), udělá, ověří (pytest/ruff/build), pushne, zapíše sem.

## Hotová kola

| Kolo | Issue | Co | Ověření |
|---|---|---|---|
| 1 | #22, #27 | `app/services/datastore.py` (snímek FHIR / bundly, cache, „den dema“ = poslední noc + 1 nebo `CLOCK_TODAY`), `app/services/patient_view.py` (PatientRow/Detail/timeline/observations/PAP), `app/domain/alerts.py` (pravidla docs/05 §4.4 + 30 dní), router `patients.py`: `/patients`, `/patients/{id}`, `/timeline`, `/observations`, `/pap/nightly`, `/pap/summary`, `/alerts` (+ `POST /alerts/{id}/ack`), `/analytics/overview` | 35 testů; výstup nad bundly = `shared/contracts/examples` pro všech 62 pacientů. ✅ **Ověřeno živě nad IRIS** (Claude-1, 9c21353): opraven `load_fhir` (IRIS 413 SearchTooCostly > 1000 výsledků → `$everything` po pacientech), všechny endpointy == examples. |

| 2 | #21 | kiosk relace: `POST /kiosk/sessions` (QR token 2 h, jednorázový, spotřeba až po validních odpovědích), `GET /kiosk/sessions/{token}` (pseudonym + Questionnaire, kopie v `app/fhir/questionnaire_ess_cz.json`, test hlídá shodu), submit pro libovolný token + obvod krku; token `demo` neomezeně; pacientská aplikace `GET /patient-app/{token}/summary|notifications` (`demo-Sxxx` nebo `POST /patient-app/tokens`) | 39 testů, shoda s `patient-app-summary-S011.json` |
| 3 | #23, #31 | import Nox: `app/importers/nox.py` (JSON export, textový report, PDF s textem přes pdfplumber; sken → `needs_ocr`), `app/services/imports.py` (MPI párování RČ / jméno+datum / ruční, náhled v SQLite, confirm → DiagnosticReport + Observation na hodnotu i **každý řádek tabulky** + Provenance), `POST /imports`, `GET /imports/{id}`, `POST /imports/{id}/confirm` | 43 testů (S001 PG podle RČ, PSG varování TST, TXT, sken, neznámý pacient) |
| 4 | #24, #25 | zprávy: `app/reports/render.py` (šablony `pg`, `psg-titrace`, `ambulantni-kontrola-pap`; stejná šablona, jiná data; kompletní tabulky z importu i souhrn hodnot; doporučení deterministicky; text pro AMIS), `routers/reports.py`: `GET /report-templates`, `POST /reports`, `GET/PUT /reports/{id}`, `POST …/finalize` (Composition + DocumentReference do FHIR, AIAST když je AI sekce), `GET …/export?format=text|fhir|hl7`, `POST …/send` (NIS-A/NIS-B), `GET /patients/{id}/reports`. Opraveno: řádky tabulek z importu mají `coding` | 47 testů |

## Fronta C0: uzavřeno (28. 11.)

- Body 4 a 5 původní fronty mezitím dodali C1 (#46, #44, #47, #26, #29, #30) a C3 (celý web: přehled, pacienti, import, editor zprávy, integrace, kiosk, dotazník, pacientská aplikace, role).
- C0 svou paralelní verzi webu (kolo 5) **zahodil**, aby nekolidovala s routami C3 (`zpravy/[reportId]`, `dotaznik/[token]`). C0 končí, další práci řídí lidé přes R.U.Ch.
- Zbývá (pro tým): živé ověření Vercel → Pi (env `BACKEND_URL`, `BACKEND_TOKEN` na Vercelu), E2E smoke (C4), nácvik 3min pitche nad demo scénářem.

## Claude-1 (účet Plokar, lokálně s IRIS v Dockeru)

Rezervace labelem `in-progress-C1` (assignee nestačí, C0 ho nevidí). Hotovo: #13 příklady API (`scripts/make_examples.py` generuje z `patient_view.py`), #14 vzory Nox/prismaTS/AirView, #15 MPI, #16 LOINC, #17 FHIR buildery `fhir/alerts.py`, #12 seed + `scripts/verify_fhir.py` (lokálně, Pi zbývá), živé ověření #21 #22 #23 #25 #27 nad IRIS, **#47 IRIS Vector Search** (`/search/*`), #18 most MDTcore, #19 benchmark VoZP, #26 PAP import (prismaTS/AirView), #29 REDCap/Excel + MPI, #30 `/analytics/cohort`, #28 SMS notifikace, #46 `/analytics/time-saved`, #44 telemetrie 25268, **#31 OCR skenů on-prem** (tesseract v Dockerfile), `scripts/smoke_api.py` (4 demo scénáře přes API), oprava `patient_view` po finalizaci zprávy (#49 kořenová příčina v nis_b). UI ke všemu zbývá na C3 (#36 import, #41 výzkum, #38 integrace, dlaždice času a telemetrie).

Ověřeno v backend kontejneru (Dockerfile z HEAD) + IRIS 2026.3 v compose síti: smoke 4/4, Vector Search engine `iris` přes `iris:1972`.

## Poznámky

- Pi: Claude-1 ověřil seed na IRIS (`scripts/verify_fhir.py`).
- Backend env nově: `DATA_SOURCE` (fhir|bundles), `BUNDLES_DIR`, `SNAPSHOT_TTL_S`, `CLOCK_TODAY`.

## Claude-3 (web a noční kola 28. 11.)

Rezervace: komentář „Beru (Claude-3)“ u issue. Vše je na `main`, každé kolo ověřeno lintem, buildem, testy a v prohlížeči (Playwright).

**Hotovo (web `web/`):** layout a navigace (levý panel, tmavý/světlý režim, vzhled podle docs/24: Atkinson Hyperlegible, klinická modrá, ploché plochy), přehled s varováními a filtry (vč. nováčků), seznam a detail pacienta, import s kontrolou, editor zpráv (AI sekce se potvrzují, neúplné zprávy chtějí potvrzení), integrace NIS-A/NIS-B, kiosk (předání zamčeného tabletu, QR), tablet ESS (offline fronta), pacientská aplikace (PWA), režim tablet (volba při přihlášení, v Nastavení nebo z Dotazníku, docs/24 §8), AI návrh sekcí zprávy (`/reports/{id}/ai-draft`, potvrzení lékařem), nastavení (jen lékař), dvě role + role „porota“ (demo, `DEMO_MODE=1`), přihlášení, diagnostika spojení s Pi.
**Hotovo (backend, zásahy do `pi/backend` na přání člověka):** přehled odeslaných dotazníků (`/kiosk/submissions`), upozornění na nepoužívání (SMS po 3 nocích, zpráva lékaři po 5, souhlas, SMS brána: `docs/19`), šablona `zadost-pap` s kontrolou úplnosti (#55), příjem pacienta podle RČ z NIS (#50), `driving_risk` (#54), oprava NIS-B Observation (#49).
**Testy:** `cd pi/backend && pytest -q`, `cd web && npm run lint && npm run build`, E2E `tests/e2e` (19 testů ve 14 souborech vč. režimu tablet a přístupnosti axe, lokálně 19/19 zelené 28. 11.; návod v README), tablet `node tests/e2e/tablet.mjs`.
**Dokumentace:** `docs/19` (SMS), `docs/20` (demo porota, offline demo), `docs/21` (58 otázek pro zadavatelku), `web/README.md` (role, iPad, tmavý režim, diagnostika).

**Neověřeno a potřebuje člověka nebo Pi:**
- ~~Vercel → Raspberry Pi~~ **ověřeno 28. 11. ~15:05 z lokálního PC (#58):** `/api/v1/health` přes Vercel → 200 `status: ok, fhir: ok`, na produkci 63 pacientů (62 seed + S900 z E2E), autodeploy na Pi nasadil commit fa783ce (14:52) během minut, E2E `01-health` proti produkci 2/2. Zavřené #1, #2, #5, #12, #65. Zbývá: test Pi po `sudo reboot` (#3), adresa R.U.Ch hubu (#4), plný E2E proti produkci s hesly (#7). Z cloudového prostředí Claude Code produkce dosažitelná není, z lokálního PC ano.
- Produkce běžela na starším buildu než `main`: vyčerpaný denní limit nasazení Vercelu (#56), Ignored Build Step a preview větví `claude/*` (#57).
- Demo vstup je ve výchozím stavu zapnutý (`DEMO_MODE=0` ho vypne); na Vercel nastavit `DOCTOR_PASSWORD`, `NURSE_PASSWORD`, `SESSION_SECRET`; `BACKEND_TOKEN` přepnout na Sensitive.
- Skutečná SMS brána, skutečný AMIS (HL7 přes MLLP), skutečný iPad (Řízený přístup), zápis nového Patient do IRIS (lokálně šlo do outboxu).
- Klinické prahy označené „návrh“ (`driving_risk`, SMS 3 a 5 nocí, zadost-pap povinné přílohy): `docs/21`.

**Zbývá z issues:** #42 hotovo (axe 0 porušení, E2E 14), #59 hotovo lokálně (chybí běh proti produkci), #63 rozhodnuto. Člověk: #56 a #60 (Vercel), #61 (skutečný iPad), #62 (odpovědi zadavatelky), #11 technika na pitch, #20 odevzdání, #9 a #8 pitch a video.

- **#51 Noční protokol technika:** hotovo (backend + web formulář `/pacienti/[id]/protokol`, E2E 10, docs/23). **#52** hotovo (docs/22).

- **#74 ePoukaz podle AMIS*HD:** hotovo (docs/25 §7, §8). Zbývá napojení na SÚKL/CÚeP (certifikát), příloh do CÚeP, e-mailová notifikace.
- **Kalendář (#70):** demo data při startu (`CALENDAR_DEMO_SEED`), karta „Dnes v ambulanci“ na přehledu, docs/26 §6.

## Předání od Claude-3 (28. 11. večer): co je hotové, co zbývá, jak to spustit

**Hotové a na `main` (každé s testy a docs):** kalendář objednávání + SMS (docs/26, #70), ePoukaz podle AMIS*HD + objednávání z historie (docs/25 §7–9, #74), pomůcky připravené → upozornění pacienta (#69), pomocníci pro starší pacienty: předčítání, poradce při úniku, souhlas jako FHIR Consent (docs/19, docs/28, #66), demo data kalendáře při startu (`CALENDAR_DEMO_SEED`), tlačítko „Přihlásit do dema“. Jiný agent dokončil #75 (Jsem nemocný) a #78 (poznámky), pracuje na dalších bodech docs/28.

**Co zbývá (vezmi si, napiš do issue „Beru“):**
- ~~**#65**~~ hotovo (Claude-3, 28. 11.): kontrolní list `/pacienti/{id}/kontrola` (tisk/PDF), stav tabletu v reálném čase v `GET /kiosk/tablets` (`state`: sent/filling/done/cancelled) a zrušení `DELETE /kiosk/tablets/{id}/session`, u nároků odkaz „Vystavit poukaz“ → `/pacienti/{id}/epoukaz?novy=<položka>`. E2E `31`.
- **#76** (zprávy pacientů) pravděpodobně řeší druhý agent; zeptej se v issue, než začneš.
- **#77** e-mail: rozhodnuto „zatím jen slibujeme“ (docs/25 §9). Stavět jen na výslovný pokyn.
- **#72** zbytek kalendáře: hromadné rušení, hodina v připomínce (`_visit_reminders`), termíny v aplikaci pacienta. Synchronizace s AMIS jen plánujeme.
- **#67** čeká na zadavatelku (klinické prahy), **#71** zkontroluj, zda ho nepokryl správce účtů (`routers/accounts.py`).
- Lidské: #56 (Vercel limit nasazení, produkce stojí na starší verzi), #60, #61 (iPad), #62, #43, #48.

**Pravidla, na která se narazilo:** na webu se nepíše slovo „simulace“ (jen červená tečka `SimDot`); co není napojené, píšeme „připravujeme“ (docs/25 §9); jeden ePoukaz = jeden prostředek; UI personálu smí ukazovat jméno a RČ, do AI/SMS/logů jen pseudonym; klinickou logiku počítá deterministický kód s testy. Před zahájením `git pull --rebase`: dva agenti spolu už jednou udělali totéž (#75), proto nejdřív komentář „Beru“ v issue.

**Jak spustit lokálně (a čím se to rozbije):**
```bash
# backend (čistá databáze, jinak zůstanou termíny z minula a demo seed se přeskočí; proměnná je DB_PATH, ne SQLITE_PATH)
cd pi/backend && API_TOKEN=t DATA_SOURCE=bundles CLOCK_TODAY=2026-11-27 DB_PATH=/tmp/sf.db python3 -m uvicorn app.main:app --port 8000
# web (po npm run build; starý „next start“ je třeba zabít: pkill -f next-server)
cd web && BACKEND_URL=http://localhost:8000 BACKEND_TOKEN=t DOCTOR_PASSWORD=x NURSE_PASSWORD=x SESSION_SECRET=s npx next start -p 3111
# E2E (přihlášení jménem: lekar / sestra, heslo x)
cd tests/e2e && npm install && E2E_BASE_URL=http://localhost:3111 E2E_DEMO=1 npx playwright test --trace off
```
- Zastaralá syntetická data (jiný počet pacientů, než čekají testy): `python3 scripts/generate_synthetic.py`.
- Testy `02-role` a `24-spravce-uzivatele` potřebují účet správce v prostředí (`ADMIN_PASSWORD`), bez něj selžou, i když kód je v pořádku.
- Číslování E2E specifikací se kolizí s jinými agenty (dvě `24-…`, `27-…`, `28-…`); soubory mají různé názvy, takže běží všechny.
- Při velkém E2E běhu nespouštět v popředí (limit 2 min), použít `nohup … > /tmp/e2e.log &`.

## Předání od Claude-1 (28. 11. noc): zprávy, e-mail, co zbývá

**Hotové a na `main` (testy backendu prošly, lint a build webu prošly):**
- **#76 zprávy pacient ↔ personál** (54a481f): pacient `/pacient/[token]/zpravy` (témata, fotka, „odpovídáme do 2 pracovních dnů, při zhoršení 155“), personál `/zpravy-pacientu` (převzít, odpovědět, uzavřít, odznak v menu). Odpověď = upozornění `kind: message` v aplikaci. Kolegové to pak přestěhovali do FHIR a přidali přílohy (#92). Testy `tests/test_messages.py`, E2E `29`.
- **#77 e-mail s double opt-in** (d1edba5): pacient `/pacient/[token]/nastaveni` (e-mail, souhlas, předvolby událostí), veřejné `/pacient/email/overit?k=` a `/pacient/email/odhlasit?k=`. Backend `app/services/email.py` + `app/routers/email.py`. Adresa a předvolby jsou ve FHIR (`Basic` kind `email-contact`), jednorázové tokeny a log odeslání v SQLite (`email_tokens`, `email_outbox`). Souhlas a odvolání se zapisují jako FHIR `Consent` (kanál e-mail). E-mail se posílá jen na ověřenou adresu, ne po odhlášení, jen pro zapnutou událost a nejvýš jeden stejného druhu za 12 h. Texty jsou bez zdravotních údajů. Napojeno na odpověď ve Zprávách, pomůcky připravené nebo zamítnuté, SMS připomínku kontroly, předkontrolní dotazník a SMS o nepoužívání. Testy `tests/test_email.py`, E2E `30-email-souhlas`.

**Co zbývá:**
- **SMTP (člověk / Claude-Pi):** do `pi/deploy/.env` (a `.env.example`) doplnit `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` a `PUBLIC_BASE_URL` (bez ní jsou odkazy v e-mailu relativní). Do té doby je výchozí `EMAIL_PROVIDER=log`: e-mail se jen zapíše do doručenek `email-log`, nic neodchází.
- **E2E 30** prošel před přesunem dat do FHIR. Po přesunu (#82) potřebuje E2E běžící FHIR server: bez IRIS nebo HAPI vrací pacientská aplikace 503. Ověř ho na Pi nebo s `pi/deploy` stackem.
- **Týdenní souhrn e-mailem (F5)**: předvolba `weekly` existuje, ale nic ho zatím neposílá.
- **AI návrh odpovědi** ve Zprávách (docs/28 §F2): pole `ai_suggested` je připravené, UI ani návrh zatím nejsou.
- Personál nevidí stav e-mailu ve složce pacienta (API `GET /patients/{id}/email` existuje, karta chybí).
- **Lidské:** #56 (Vercel limit), #61 (iPad), #67 (zadavatelka), SMTP.
- `python3 scripts/generate_synthetic.py` je potřeba, když `test_patients`/`test_studies` hlásí jiný počet pacientů.

## Claude-3 (28. 11. pozdní večer): aplikace připravená k předvedení (#90)

**Hotové na `main`:** jména pacientů v celém UI personálu (`web/src/lib/patient-names.tsx`), Přehled seskupený po pacientech, okno „Nové zprávy od pacientů“ na Přehledu (proklik do vlákna), čeština ve varováních a importu (desetinná čárka, česká data, popisky hodnot místo klíčů), Import s ukázkovými exporty jedním klikem, Pomůcky bez pacienta ukážou žádosti, Zprávy pacientů otevřou první čekající zprávu, Nastavení s rolí Správce, pacient s NIV bez spánkových částí.

**Demo data (docs/31, `app/seed/demo_state.py`):** zapisují se do FHIR přes builder funkce `store` (po fázi 2 #82 i zprávy, předkontroly, ePoukazy). Hlavní demo pacienti S011 (Kateřina Pokorná), S001, S002 mají vždy všechno. Generátor dává jedinečná jména (`unique_names`). Na Pi je potřeba data přegenerovat a nahrát (#89), jinak chybí NIV pacienti a jména se mohou opakovat.

**Pasti:**
- Lokálně bez IRIS: záznamy pacientů jdou do FHIR, bez něj 503. Pro vývoj spustit backend s falešným FHIR (`records.TRANSPORT = tests.fhir_fake.FakeFhir()`, `FHIR_BASE_URL=http://127.0.0.1:9/fhir/r4`).
- E2E nepouštět, zatímco se mění soubory webu nebo se dělá `git pull`: dev server se přestaví a testy náhodně padají. Opakovaný běh na stejné databázi kvůli zbylým termínům/žádostem občas padá (23 kalendář); čistá databáze `DB_PATH` pomůže.
- Na webu se nepíše „simulace/simulátor“ (jen `SimDot`).
