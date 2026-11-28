# AGENTS.md: pravidla pro všechny AI agenty (a lidi)

Projekt **ClinicFlow** (pracovní název) vzniká na hackathonu **Hack jak Brno 2026** (27.–29. 11. 2026, FN u sv. Anny), **výzva č. 3 „Digitální spánkové centrum“** (FN Brno, MVDr. Michaela Pavlacká). Paralelně pracují **4 vývojové Claude účty + 1 Claude na Raspberry Pi**. Čas je to nejcennější, co máme, proto všichni dodržují tento protokol.

## 0. Než cokoli uděláš (5 minut)

1. `git pull --rebase origin main`
2. **Připoj se do R.U.Ch** (povinné pro každého agenta na každém počítači), viz [docs/10_RUCH.md](docs/10_RUCH.md):
   ```bash
   node .ruch/ruch.mjs join <KÓD-NEBO-ODKAZ> --name <Claude-1|Claude-2|Claude-3|Claude-4|Claude-Pi>
   node .ruch/ruch.mjs start "<plán>" --area <tvoje oblast z tabulky níže>
   node .ruch/ruch.mjs in
   ```
   Klient `.ruch/ruch.mjs` stáhne hook `.claude/hooks/session-start.sh` sám. Když chybí, stáhni ho podle [docs/10_RUCH.md](docs/10_RUCH.md). Kód místnosti ti dá člověk.
3. Přečti svůj startovní prompt v [docs/prompts/](docs/prompts/) a svoje issues na GitHubu (label `claude-N`).
4. U všeho, co sahá na data, přečti [docs/05_FHIR_MODEL.md](docs/05_FHIR_MODEL.md). U API přečti [docs/04_ARCHITEKTURA.md](docs/04_ARCHITEKTURA.md) §5 (kontrakty).

## 1. Kdo co vlastní (oblasti = `--area` v R.U.Ch)

| Agent | Role | Oblast (cesty) |
|---|---|---|
| **Claude-1** | Lead, data, FHIR, integrace, odevzdání | `shared/`, `data/`, `scripts/`, `docs/`, `pi/backend/app/fhir/`, `pi/backend/app/seed/`, kořenové soubory |
| **Claude-2** | Backend: API, importy, zprávy, konektory NIS | `pi/backend/` (kromě `app/fhir/`, `app/seed/`) |
| **Claude-3** | Frontend a UX: tablet, dashboard, zprávy | `web/` |
| **Claude-4** | DevOps, QA, demo a pitch | `.github/`, `tests/`, `pitch/` |
| **Claude-Pi** | Provoz Raspberry Pi | `pi/deploy/` |

Detail, harmonogram a závislosti: [docs/08_TYM_4_CLAUDE.md](docs/08_TYM_4_CLAUDE.md).

- **Cizí oblast needituj.** Potřebuješ změnu jinde? `node .ruch/ruch.mjs request <Vlastník> "co" "proč/kontrakt"`.
- Než edituješ soubor: `claim <soubor> --why "…"`, po commitu `release`.
- Kontrakt (API, JSON, FHIR ID, kódy) měníš **nejdřív v dokumentaci** (`docs/04`, `docs/05`, `shared/contracts/`) a oznámíš v R.U.Ch T1 jako `⚠️ KONTRAKT`.

## 2. Git: všechno jde na `main`

Detail: [docs/09_GIT_WORKFLOW.md](docs/09_GIT_WORKFLOW.md).

- Pracuj přímo na `main`, commituj **malé kroky často** (každých 15–30 min nebo po každé funkční věci).
- Před každým push: `git pull --rebase origin main`, pak `git push origin main`. Při konfliktu v cizí oblasti nic nepřepisuj, napiš vlastníkovi.
- **Nikdy `push --force` na `main`.** Nikdy `git reset --hard` nad cizí prací.
- Zálohy dělá automaticky GitHub Action (`backup/*` větve každé 2 h). Ručně: `scripts/backup.sh`.
- Commit zpráva: `[C1] co se změnilo (#issue)`, kde `C1`–`C4`/`Pi` je agent.
- `main` musí být vždy nasaditelný: push spouští deploy na Vercel (web) a autodeploy na Pi (backend). Rozbitý build oprav do 10 minut, nebo commit revertni (`git revert`).

## 3. Pravidla obsahu (klinika a data)

- **Žádná skutečná pacientská data v repu ani v LLM.** Jen anonymizované podklady v `data/zadani/` a syntetická data. Jméno, RČ, adresa nikdy (ani v testech, logech, screenshotech).
- Aplikaci používají jen lékaři, sestry a správci, proto UI personálu **ukazuje jméno, RČ a datum narození** (rozhodnutí majitele 28. 11.). V demu jsou to vymyšlené osoby s RČ s neplatnou kontrolní číslicí (`scripts/check_pii.py`). Pseudonym `S001 · žena · 72 let` (`display`) zůstává pro AI/LLM, SMS, exporty mimo nemocnici a logy: jméno a RČ tam nikdy nejdou.
- **Klinickou logiku počítá deterministický kód s testy**, ne LLM: skóre ESS, BMI, tíže OSA podle AHI, adherence k PAP, signální kódy VZP, nároky na komponenty. Prahy jsou v `docs/05_FHIR_MODEL.md` §4 se zdrojem.
- **AI jen navrhuje:** extrakce ze skenů a návrh textu zprávy. AI výstup je v UI vizuálně odlišený, do záznamu jde až po potvrzení lékařem a zapíše se `Provenance` + `meta.security` `AIAST`. Když údaj chybí, napiš „údaj chybí“, nikdy nedomýšlej.
- Nesoulad v datech (např. TST ≠ součet stadií) **ukaž lékaři, neopravuj ho potichu**.
- Jednotky v UCUM. Tlak PAP ukládej v `cm[H2O]`; přístroje Löwenstein hlásí hPa, převod 1 hPa = 1,0197 cm H2O.
- Řešení **nesmí být svázané s NIS (AMIS)**. Všechno k NIS jde přes konektor (`pi/backend/app/connectors/`), nikdy natvrdo.

## 4. Kvalita a „hotovo“

- Hotovo = funguje na produkci (Vercel + Pi), prošly lint a testy, issue je zavřené s krátkým popisem a v R.U.Ch je `task <id> review` nebo zpráva v T1.
- Backend: `cd pi/backend && pytest -q` a `ruff check .`. Web: `cd web && npm run lint && npm run build`.
- Nevymýšlej soubory, funkce ani výsledky. Když nevíš, zeptej se v R.U.Ch (`ask human "…"`) nebo zapiš blokér do issue.
- Secrets nikdy do gitu (`.env`, tokeny, hesla). Vzory jsou v `*.env.example`.
- Piš česky (UI, dokumentace, commity). Kód a identifikátory anglicky.

## 5. Mapa repa

```
AGENTS.md / CLAUDE.md        pravidla (tento soubor)
README.md                    přehled projektu a rychlý start
RASPBERRY_PI.md              návod pro Claude-Pi (příprava RPi k provozu)
docs/                        zadání, rešerše, strategie, architektura, FHIR, konektory, tým, pitch
docs/prompts/                startovní prompty pro Claude-1…4 a Claude-Pi
data/zadani/                 originální podklady výzvy (anonymizované)
data/extrahovano/            strukturovaný přepis vzorových pacientů S001, S002
data/synthetic/              generovaná syntetická FHIR data (scripts/generate_synthetic.py)
shared/                      FHIR artefakty (Questionnaire ESS, CodeSystem) a kontrakty FE↔BE
pi/backend/                  FastAPI backend (běží na Raspberry Pi)
pi/deploy/                   docker-compose (IRIS/HAPI + backend), autodeploy, systemd, tunel
web/                         Next.js 16 frontend (Vercel)
tests/e2e/                   Playwright smoke testy
pitch/                       prezentace a demo scénář
scripts/                     generátor dat, seed, zálohy, gh setup
.claude/skills/              sdílené skills (R.U.Ch, IRIS FHIR, Next/shadcn, testy, slidy)
```
