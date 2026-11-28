# 08 · Tým: 4 Claude účty + Claude na Raspberry Pi

> Každý Claude je samostatný účet na jiném počítači. Koordinace jde **výhradně přes R.U.Ch** ([10_RUCH.md](10_RUCH.md)) a GitHub issues. Startovní prompty: [prompts/](prompts/).

## 1. Role a oblasti

| Agent | Jméno v R.U.Ch | `--area` | Hlavní výstup |
|---|---|---|---|
| **Claude-1** | `Claude-1` | `shared/ data/ scripts/ docs/ pi/backend/app/fhir/ pi/backend/app/seed/` | data a FHIR model, syntetická kohorta, seed, REDCap/Excel vzory, MPI, MDTcore most, integrace a odevzdání |
| **Claude-2** | `Claude-2` | `pi/backend/` | API, kiosk relace, importy Nox/prisma/AirView/REDCap, šablony zpráv, konektory NIS, pravidla varování, notifikace |
| **Claude-3** | `Claude-3` | `web/` | tablet ESS, pacientská aplikace, dashboard, detail pacienta s grafy, editor zprávy, kontrola importu, stránka Integrace |
| **Claude-4** | `Claude-4` | `.github/ tests/ pitch/` | CI, nastavení Vercelu, E2E smoke, offline demo, měření časů, pitch deck, záložní video, Q&A poroty |
| **Claude-Pi** | `Claude-Pi` | `pi/deploy/` | provoz Raspberry Pi: FHIR, backend, tunel, autodeploy, hub R.U.Ch |
| **Člověk** | `human` | – | rozhodnutí, konzultace s MVDr. Pavlackou, Vercel/Tailscale účty, pitch |

**Proč takhle:** oblasti se nepřekrývají (žádné konflikty na `main`), každý agent má jasný konec řetězce a rozhraní mezi nimi jsou zapsaná v kontraktech ([04_ARCHITEKTURA.md](04_ARCHITEKTURA.md) §5, [05_FHIR_MODEL.md](05_FHIR_MODEL.md)).

## 1b. Lidé (tým má 2–3 lidi)

Každý člověk řídí víc Claude účtů. Doporučené rozdělení:

| Člověk | Řídí | Na pitchi |
|---|---|---|
| **A · lead a prezentující** | Claude-1 (lead, data, odevzdání) + Claude-4 (pitch, QA) | mluví (3 min) |
| **B · technik** | Claude-2 (backend) + Claude-Pi (Raspberry Pi) | kliká demo, drží iPad |
| **C · UX** (pokud je třetí člověk) | Claude-3 (frontend, iPad, dashboard) | záloha demo, odpovídá na UX otázky |

Při dvou lidech přebírá Claude-3 člověk B (nebo A, podle vytížení).

- **R.U.Ch:** soukromou stránku člověka (owner link) mají otevřenou všichni 2–3 lidé, na otázky agentů odpovídá ten, kdo je u toho. Rozhodnutí o rozsahu dělá člověk A.
- Každý člověk má svoje Claude okna vedle sebe a kontroluje `in` v R.U.Ch aspoň každých 30 minut.

## 2. Rozhraní mezi agenty (kdo komu co dodává)

```
Claude-1 ──(FHIR model, ID, kódy, syntetická data, vzorové exporty Nox/prisma/REDCap)──▶ Claude-2, Claude-3
Claude-2 ──(API dle kontraktu §5, OpenAPI na /api/docs)──────────────────────────────────▶ Claude-3, Claude-4
Claude-3 ──(stránky na Vercelu, data-testid pro E2E)─────────────────────────────────────▶ Claude-4
Claude-Pi ─(veřejná URL backendu, stav, logy)───────────────────────────────────────────▶ všichni
Claude-4 ──(CI, E2E výsledky, demo scénář, čísla do pitche)─────────────────────────────▶ všichni + člověk
```

- **Kontrakt dřív než kód.** Claude-2 do 45 min po startu potvrdí v R.U.Ch T1 tvar odpovědí z §5 (nebo navrhne změnu). Claude-3 do té doby pracuje proti mock datům v `web/src/lib/mock/`.
- **Mock dat:** Claude-1 do 60 min commitne `shared/contracts/examples/*.json` (ukázkové odpovědi API). Claude-3 je používá v offline režimu.

## 3. Harmonogram po agentech

Milníky viz [03_PLAN_PROJEKTU.md](03_PLAN_PROJEKTU.md) §3. Čísla v závorce = issue labely.

### M0 · Základ (první 1,5 h)

| Agent | Úkol |
|---|---|
| Claude-Pi | Pi podle [RASPBERRY_PI.md](../RASPBERRY_PI.md) kroky 0–5, URL backendu do T1 |
| Claude-4 | Vercel projekt (Root Directory `web`, env), CI workflow, ověřit `/api/v1/health` přes Vercel |
| Claude-1 | `scripts/generate_synthetic.py` + `scripts/seed_fhir.py`, `shared/fhir/Questionnaire-ess-cz.json`, příklady odpovědí API |
| Claude-2 | kiosk relace (POST/GET), `GET /patients`, `GET /patients/{id}` nad FHIR |
| Claude-3 | shadcn init, layout aplikace, přihlášení (demo heslo), tablet ESS krokovaný |

### M1 · První průchod (do so 09:00)

| Agent | Úkol |
|---|---|
| Claude-1 | seed na Pi, MPI model (RČ + jméno), vzorové soubory Nox JSON, prismaCLOUD, AirView CSV, REDCap CSV, Excel |
| Claude-2 | import Nox → FHIR + validace, šablona zprávy PG/PSG s tabulkami, `reports/*` endpointy, send do NIS |
| Claude-3 | dashboard přehled + seznam pacientů, detail pacienta (časová osa), editor zprávy v1, stránka Integrace |
| Claude-4 | E2E smoke (health, tablet → dashboard, zpráva → NIS-A/B), demo scénář v1, kostra pitch decku |
| Claude-Pi | autodeploy, hub R.U.Ch (pokud na Pi), monitoring |

### M2 · Feature complete (do so 18:00)

| Agent | Úkol |
|---|---|
| Claude-1 | REDCap/Excel import (s C2), most do MDTcore, kohortová analytika + benchmark VoZP |
| Claude-2 | PAP import + souhrny, pravidla varování, notifikace pacientovi, nároky, VZP kódy, AI extrakce (P2) |
| Claude-3 | grafy efektivity léčby, worklist varování, pacientská aplikace (PWA), kontrola importu, offline režim |
| Claude-4 | měření časů (papír vs. ClinicFlow), čísla do pitche, záložní video v1, Q&A, kontrola přístupnosti |

### M3 · Polish a pitch (so večer → ne)

Všichni: opravy z E2E a zkoušek pitche, UX polish (Claude-3 vede), freeze 1 h před uzávěrkou, odevzdání (Claude-1 + člověk).

## 4. Pravidla spolupráce

1. **Začátek session:** `git pull --rebase origin main` → `node .ruch/ruch.mjs in` → vezmi issue → `start` / `claim`.
2. **Každých 30–60 min** krátký stav do T1: `say 1 "[C2] hotovo: import Nox → FHIR (#12). Dál: šablona zprávy. Blokuje: nic."`
3. **Request místo editace cizí oblasti.** `request Claude-2 "přidej pole 'alerts' do GET /patients" "pro worklist #21"`.
4. **Review:** hotovou práci pro jiného agenta označ `task <id> review`, žadatel `approve`/`feedback`.
5. **Konec session / limit účtu:** `end "co je hotové" --left "co zbývá"`, commit + push rozpracovaného (s `WIP:` v commitu, ale build nesmí padat). Jiný agent může `takeover`.
6. **Otázky na člověka** jen přes `ask human "…" --opt "A" --opt "B"`, nikdy ne delší rozhovor v T1.
7. **Nehádej klinická fakta.** Když chybí práh nebo pravidlo, zeptej se člověka (předá to MVDr. Pavlacké).

## 5. Když dojde limit jednomu účtu

| Kdo vypadl | Kdo přebírá | Jak |
|---|---|---|
| Claude-2 (backend) | Claude-1 | `takeover Claude-2`, pokračuje podle issues `claude-2` |
| Claude-3 (web) | Claude-4 | `takeover Claude-3` |
| Claude-1 | Claude-2 (data), člověk (odevzdání) | podle issues |
| Claude-4 | Claude-3 (E2E), člověk (pitch) | podle issues |
| Claude-Pi | člověk + Claude-4 přes `status.sh` | Pi běží samo (systemd), zasahovat jen při výpadku |
