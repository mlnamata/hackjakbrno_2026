# ClinicFlow: Digitální spánkové centrum

**Hack jak Brno 2026 · výzva č. 3 · FN Brno, Spánkové centrum (MVDr. Michaela Pavlacká)**

Jeden datový tok pro spánkovou medicínu: **dotazník na tabletu → diagnostika (Nox) → domácí PAP terapie (prismaCLOUD, AirView) → automatická klinická zpráva → databáze, dashboard a výzkum**. Nezávisle na nemocničním systému: k AMIS i k jeho nástupci se připojujeme vyměnitelnými konektory nad **HL7 FHIR R4**.

**Produkce:** <https://somnoflow.reachout.cz> (personál) · bez hesla: tlačítka Lékař / Sestra / Pacient na přihlášení, porota [/demo](https://somnoflow.reachout.cz/demo) · pacientský portál [/pacient](https://somnoflow.reachout.cz/pacient). Všechna data jsou syntetická.

> **Pro AI agenty:** začni v [AGENTS.md](AGENTS.md). Povinně používáš **R.U.Ch** ([docs/10_RUCH.md](docs/10_RUCH.md)) a pushuješ na `main` ([docs/09_GIT_WORKFLOW.md](docs/09_GIT_WORKFLOW.md)).
> **Pro Claude na Raspberry Pi:** postupuj podle [RASPBERRY_PI.md](RASPBERRY_PI.md).

## Problém (ze zadání a konzultace)

- Dotazníky a antropometrie se vyplňují **na papír a ručně přepisují** do NIS.
- Výsledky diagnostiky se do zprávy **kopírují jako text, ne jako kompletní tabulka**.
- Data z PAP cloudů (AirView, prismaCLOUD) se při kontrole **tisknou a přepisují**.
- Výzkumná data se z AMIS zadávají ručně, evidence je **roztříštěná v REDCap a Excelu**.
- **1 pacient = 20 min administrativy**, celkem **~1 200 hodin ročně**. Přístroj stojí **35–100 tis. Kč** a nikdo včas nevidí, že ho pacient přestal používat.
- Z dat VoZP (4 263 pacientů): **29,9 %** pacientů, kteří dostali přístroj v 1. roce, nemá ve 2. roce žádné příslušenství ani telemetrickou kontrolu ([docs/15_DATA_VOZP.md](docs/15_DATA_VOZP.md)).

## Co ukážeme (4 povinné body zadání + bonusy)

| # | Zadání (slide 5) | ClinicFlow |
|---|---|---|
| 1 | Dotazník na tabletu, ESS se skóre | Tablet/PWA přes QR, ESS + antropometrie, skóre a BMI okamžitě, zápis do FHIR |
| 2 | Databáze a dashboard | FHIR R4 (InterSystems IRIS) jako jedna databáze, sjednocení REDCap/Excel, dashboard s varováními a grafy efektivity léčby |
| 3 | Automatická klinická zpráva s kompletní tabulkou | Import reportu Nox/prisma → strukturovaná data → zpráva podle šablony („stejná šablona, jiná data“), tabulky 1:1, export text/PDF/FHIR/HL7 |
| 4 | Přenositelnost, 2 simulované NIS | Konektor NIS-A (AMIS-like, HL7 v2) a NIS-B (FHIR-native), přepínání za běhu jedním kliknutím |
| + | Konzultace | Pacientská aplikace s upozorněním na nepoužívání přístroje, varování pro lékaře, signální kódy VZP, nároky na komponenty |

## Architektura v kostce

```
Tablet / telefon pacienta ─┐
Prohlížeč lékaře ──────────┼──▶ Vercel: Next.js 16 (web/) ──/api/* + token──▶ Raspberry Pi (Tailscale Funnel)
                           │                                                  ├─ FastAPI backend (pi/backend)
                           │                                                  ├─ InterSystems IRIS for Health: FHIR R4
                           │                                                  │   (fallback HAPI FHIR)
                           │                                                  └─ simulátory NIS-A / NIS-B
Nox, prismaCLOUD, AirView ─┴── importy (PDF/CSV/API) ──▶ konektory ──▶ FHIR ──▶ zpráva ──▶ NIS-A | NIS-B
```

Detail: [docs/04_ARCHITEKTURA.md](docs/04_ARCHITEKTURA.md). Datový model: [docs/05_FHIR_MODEL.md](docs/05_FHIR_MODEL.md).

## Stav: co funguje (ověřeno nad InterSystems IRIS for Health 2026.3)

| Oblast | API (`/api/v1`) | Pozn. |
|---|---|---|
| Pacienti, časová osa, PAP, worklist varování | `/patients*`, `/alerts` | 62 syntetických pacientů, příběhy S011–S022 (nepoužívání, únik, AHI, data, nároky) |
| Tablet ESS (QR token) | `/kiosk/sessions*` | zápis QuestionnaireResponse + Observation do FHIR, offline outbox |
| Importy | `/imports` | Nox JSON/TXT/PDF **i naskenované PDF přes OCR on-prem**, prismaTS CSV, AirView CSV, REDCap, Excel; MPI podle RČ / jména + data narození |
| Zprávy a NIS | `/reports*`, `/connectors*`, `/sim/*` | šablony PG / PSG / kontrola PAP, odeslání do NIS-A (HL7 v2) i NIS-B (FHIR) |
| IRIS Vector Search | `/search/reports`, `/search/similar` | hledání ve zprávách a podobní pacienti přímo v IRIS SQL (`VECTOR_COSINE`) |
| Výzkum a provoz | `/analytics/*`, `/telemetry/*`, `/notifications/dispatch` | benchmark VoZP, kohorty, ušetřený čas, telemetrie 25268 (návrh), SMS při nepoužívání |
| Most do MDTcore | `/connectors/mdtcore/send` | souhrn spánku jako FHIR komorbidita |

Web (Next.js 16, `web/src/app`) běží na produkci: přehled s varováními, pacienti a složka pacienta, kalendář objednávek, import, editor zpráv a tvorba dokumentu, ePoukaz, pomůcky, zprávy pacientů, integrace NIS, správa uživatelů, tablet/kiosk pro dotazník a pacientský portál `/pacient`. E2E testy (Playwright): `tests/e2e`. Otevřené úkoly: GitHub issues, stav předávky: [docs/HANDOFF.md](docs/HANDOFF.md).

## Rychlý start

```bash
git clone https://github.com/mlnamata/hackjakbrno_2026 && cd hackjakbrno_2026
python3 scripts/generate_synthetic.py                       # 62 pacientů → data/synthetic/bundles
```

Backend bez FHIR serveru (čte syntetické bundly):

```bash
cd pi/backend && pip install -r requirements-dev.txt && pytest -q
DATA_SOURCE=bundles BUNDLES_DIR=../../data/synthetic/bundles API_TOKEN=dev uvicorn app.main:app --reload
```

Celá sestava s IRIS v Dockeru (jako na Pi):

```bash
cp pi/deploy/.env.example pi/deploy/.env                      # doplň API_TOKEN
docker compose -f pi/deploy/docker-compose.yml --profile iris up -d --build
FHIR_BASE_URL=http://127.0.0.1:52773/fhir/r4 FHIR_USER=SuperUser FHIR_PASSWORD=SYS python3 scripts/seed_fhir.py
FHIR_BASE_URL=http://127.0.0.1:52773/fhir/r4 FHIR_USER=SuperUser FHIR_PASSWORD=SYS python3 scripts/verify_fhir.py
SMOKE_BASE_URL=http://127.0.0.1:8000 SMOKE_TOKEN=<API_TOKEN> python3 scripts/smoke_api.py   # 4 demo scénáře
```

Na Windows používej `127.0.0.1`, ne `localhost` (každý dotaz jinak čeká ~2 s).

```bash
cd web && npm install && cp .env.example .env.local && npm run dev
```

Raspberry Pi (celý backend + FHIR server): [RASPBERRY_PI.md](RASPBERRY_PI.md).

## Dokumentace

| Soubor | Obsah |
|---|---|
| [docs/00_ZADANI.md](docs/00_ZADANI.md) | Zadání výzvy, podklady, poznámky z konzultace |
| [docs/01_RESERSE_VITEZU.md](docs/01_RESERSE_VITEZU.md) | Vítězové Hack jak Brno 2024/2025 a Rakathonu 2025/2026, co z toho plyne |
| [docs/02_STRATEGIE_VYHRY.md](docs/02_STRATEGIE_VYHRY.md) | Jak vyhrát: kritéria, wow momenty, rizika |
| [docs/03_PLAN_PROJEKTU.md](docs/03_PLAN_PROJEKTU.md) | **Detailní plán celého projektu**: moduly, priority, harmonogram, milníky |
| [docs/04_ARCHITEKTURA.md](docs/04_ARCHITEKTURA.md) | Architektura, nasazení, API kontrakty |
| [docs/05_FHIR_MODEL.md](docs/05_FHIR_MODEL.md) | FHIR R4 model, ID, kódy, klinické prahy |
| [docs/06_KONEKTORY.md](docs/06_KONEKTORY.md) | NIS-A/NIS-B, Nox, prismaCLOUD, AirView, REDCap/Excel |
| [docs/07_KOMPATIBILITA_MDTCORE.md](docs/07_KOMPATIBILITA_MDTCORE.md) | Propojení s projektem Rakhaton2026 (MDTcore) |
| [docs/08_TYM_4_CLAUDE.md](docs/08_TYM_4_CLAUDE.md) | Rozdělení práce pro 4 Claude + Claude-Pi |
| [docs/09_GIT_WORKFLOW.md](docs/09_GIT_WORKFLOW.md) | Vše na `main`, zálohy do `backup/*` |
| [docs/10_RUCH.md](docs/10_RUCH.md) | R.U.Ch: koordinace agentů |
| [docs/22_PREDKONTROLNI_DOTAZNIK.md](docs/22_PREDKONTROLNI_DOTAZNIK.md) | Předkontrolní mikro-dotazník: pacient vyplní před kontrolou ESS, potíže a komponenty |
| [docs/21_OTAZKY_PRO_ZADAVATELKU.md](docs/21_OTAZKY_PRO_ZADAVATELKU.md) | Otázky pro zadavatelku s předpoklady a prioritami (SMS, AMIS, role, 25268, GDPR) |
| [docs/20_DEMO_POROTA.md](docs/20_DEMO_POROTA.md) | Demo režim pro porotu: vstup bez hesla, práva, průchod, příprava |
| [docs/19_UPOZORNENI_SMS.md](docs/19_UPOZORNENI_SMS.md) | Upozornění na nepoužívání přístroje: SMS pacientovi po 3 nocích, zpráva lékaři po 5 |
| [docs/11_SKILLS.md](docs/11_SKILLS.md) | Vybrané skills a kdy je použít |
| [docs/12_PITCH_A_DEMO.md](docs/12_PITCH_A_DEMO.md) | Pitch, demo scénář, otázky poroty |
| [docs/13_BEZPECNOST_GDPR.md](docs/13_BEZPECNOST_GDPR.md) | Ochrana dat, GDPR, MDR/AI Act |
| [docs/14_CHECKLIST.md](docs/14_CHECKLIST.md) | Kontrolní seznam před odevzdáním |
| [docs/15_DATA_VOZP.md](docs/15_DATA_VOZP.md) | Data VoZP „Spánkové poruchy“ a jejich využití |
| [docs/16_VYLEPSENI.md](docs/16_VYLEPSENI.md) | Vylepšení nad rámec zadání (rychlé výhry, bonusy, roadmapa) |
| [docs/17_OVERENI.md](docs/17_OVERENI.md) | Ověření přípravy: pokrytí konzultace, testy, opravy |
| [docs/18_ZJISTENO.md](docs/18_ZJISTENO.md) | Exporty Nox/prisma/AirView, prahy varování se zdroji, datový slovník REDCap |
| [docs/23_NOCNI_PROTOKOL.md](docs/23_NOCNI_PROTOKOL.md) | Digitální noční protokol spánkového technika |
| [docs/24_DESIGN.md](docs/24_DESIGN.md) | Design: zdůvodnění a pravidla |
| [docs/25_ERECEPT_EPOUKAZ.md](docs/25_ERECEPT_EPOUKAZ.md) | eRecept / ePoukaz, kontrola objednávek, export pro pojišťovnu |
| [docs/26_KALENDAR.md](docs/26_KALENDAR.md) | Kalendář objednávání pacientů |
| [docs/27_SPRAVCE_UZIVATELE.md](docs/27_SPRAVCE_UZIVATELE.md) | Správce a uživatelské účty personálu |
| [docs/28_PACIENTSKY_PORTAL.md](docs/28_PACIENTSKY_PORTAL.md) | Pacientský portál: poznámky, zprávy, e-mail, omluvené noci |
| [docs/29_DOTAZNIKY_MEZI_KONTROLAMI.md](docs/29_DOTAZNIKY_MEZI_KONTROLAMI.md) | Dotazníky mezi kontrolami (ESS každých 90 dní) |
| [docs/30_MODULY.md](docs/30_MODULY.md) | Moduly dlouhodobého sledování (spánek, domácí ventilace) |
| [docs/HANDOFF.md](docs/HANDOFF.md) | Předávka: co je hotové, co zbývá, co je neověřené |
