# SomnoFlow: Digitální spánkové centrum

**Hack jak Brno 2026 · výzva č. 3 · FN Brno, Spánkové centrum (MVDr. Michaela Pavlacká)**

Jeden datový tok pro spánkovou medicínu: **dotazník na tabletu → diagnostika (Nox) → domácí PAP terapie (prismaCLOUD, AirView) → automatická klinická zpráva → databáze, dashboard a výzkum**. Nezávisle na nemocničním systému: k AMIS i k jeho nástupci se připojujeme vyměnitelnými konektory nad **HL7 FHIR R4**.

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

| # | Zadání (slide 5) | SomnoFlow |
|---|---|---|
| 1 | Dotazník na tabletu, ESS se skóre | Tablet/PWA přes QR, ESS + antropometrie, skóre a BMI okamžitě, zápis do FHIR |
| 2 | Databáze a dashboard | FHIR R4 (InterSystems IRIS) jako jedna databáze, sjednocení REDCap/Excel, dashboard s varováními a grafy efektivity léčby |
| 3 | Automatická klinická zpráva s kompletní tabulkou | Import reportu Nox/prisma → strukturovaná data → zpráva podle šablony („stejná šablona, jiná data“), tabulky 1:1, export text/PDF/FHIR |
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

## Rychlý start

```bash
git clone https://github.com/mlnamata/hackjakbrno_2026 && cd hackjakbrno_2026
```

```bash
cd pi/backend && pip install -r requirements-dev.txt && pytest -q && uvicorn app.main:app --reload
```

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
| [docs/11_SKILLS.md](docs/11_SKILLS.md) | Vybrané skills a kdy je použít |
| [docs/12_PITCH_A_DEMO.md](docs/12_PITCH_A_DEMO.md) | Pitch, demo scénář, otázky poroty |
| [docs/13_BEZPECNOST_GDPR.md](docs/13_BEZPECNOST_GDPR.md) | Ochrana dat, GDPR, MDR/AI Act |
| [docs/14_CHECKLIST.md](docs/14_CHECKLIST.md) | Kontrolní seznam před odevzdáním |
| [docs/15_DATA_VOZP.md](docs/15_DATA_VOZP.md) | Data VoZP „Spánkové poruchy“ a jejich využití |
| [docs/16_VYLEPSENI.md](docs/16_VYLEPSENI.md) | Vylepšení nad rámec zadání (rychlé výhry, bonusy, roadmapa) |
| [docs/17_OVERENI.md](docs/17_OVERENI.md) | Ověření přípravy: pokrytí konzultace, testy, opravy |
| [docs/18_ZJISTENO.md](docs/18_ZJISTENO.md) | Exporty Nox/prisma/AirView, prahy varování se zdroji, datový slovník REDCap |
