# 03 · Detailní plán celého projektu

> Jediný zdroj pravdy pro rozsah, priority a harmonogram. Úkoly jsou na GitHubu jako issues (label `claude-N`, `M0`–`M3`, `P0`–`P2`). Když se plán mění, uprav nejdřív tento soubor a oznam to v R.U.Ch T1.

## 1. Cíl

Funkční prototyp **ClinicFlow**, který na živém demu ukáže **všechny 4 body ze slidu 5** zadání a k tomu odpoví na **všechny body z konzultace** (tabulka v [00_ZADANI.md](00_ZADANI.md) §3). Porota musí odejít s pocitem: *„tohle by FN Brno mohla zítra pilotovat“*.

**Zlaté pravidlo:** systém sbírá, propojuje, počítá a připravuje. **Rozhoduje a podepisuje lékař.**

## 2. Moduly a požadavky

Priorita: **P0** = bez toho neprojdeme (slide 5) · **P1** = konzultace, výrazně zvyšuje šanci · **P2** = bonus.

### M1 · Pacientský vstup: tablet a pacientská aplikace

| ID | Požadavek | P | Vlastník |
|---|---|---|---|
| M1.1 | Personál vytvoří relaci pro pacienta: QR kód s jednorázovým tokenem (platnost 2 h). Tablet nepíše jméno ani RČ. | P0 | C2 (API), C3 (UI) |
| M1.2 | ESS podle formuláře FN Brno: 8 situací, odpovědi 0–3, velká tlačítka, jedna otázka na obrazovku, návrat zpět; **cílové zařízení iPad (Safari, PWA na ploše, režim Řízený přístup)** | P0 | C3 |
| M1.3 | Antropometrie: výška, váha (zváženo / dotazem), obvod krku (vyplní sestra), BMI automaticky | P0 | C3, C2 |
| M1.4 | Okamžité skóre + interpretace pro personál, pro pacienta jen „Děkujeme“ | P0 | C3 |
| M1.5 | Zápis do FHIR: QuestionnaireResponse + Observation (ESS, výška, váha, BMI). Při výpadku outbox. | P0 | C2 (hotová kostra) |
| M1.6 | Offline fronta na tabletu (localStorage) a odeslání po obnovení sítě | P1 | C3 |
| M1.7 | **Pacientská aplikace (PWA)**: moje terapie (adherence za 7/30 dní, včerejší noc), termín kontroly, ESS před kontrolou | P1 | C3 |
| M1.8 | **Upozornění na nepoužívání přístroje**: pravidlo (např. 3 noci po sobě < 4 h) → notifikace v aplikaci + simulovaná SMS/e-mail (log) | P1 | C2 (pravidla), C3 (UI) |
| M1.9 | Živé demo s porotou: QR na **prvním** slidu, porotci vyplní ESS na telefonu, dashboard se aktualizuje (pitch 3 min) | P0 | C3, C4 |

### M2 · Import diagnostiky (Nox PG/PSG)

| ID | Požadavek | P | Vlastník |
|---|---|---|---|
| M2.1 | Vzorový „digitální export“ Nox (JSON/CSV) odvozený z reportu S001 (`data/extrahovano/`) | P0 | C1 |
| M2.2 | Parser exportu → DiagnosticReport + Observation pro **každý řádek tabulky** (respirační události, SpO₂, architektura spánku, TF) | P0 | C2 |
| M2.3 | Validace: TST vs. součet stadií, jednotky, chybějící sloupce; varování ukázat, neopravovat | P0 | C2 (logika hotová v `domain/sleep.py`) |
| M2.4 | Obrazovka „Kontrola importu“: náhled tabulek, varování, potvrzení lékařem | P0 | C3 |
| M2.5 | **Report PDF → FHIR** (konzultace): textové PDF → parser (pdfplumber); sken → OCR (tesseract `ces`) nebo AI extrakce; pacient z hlavičky PDF přes MPI | P1 | C2 |

### M3 · Domácí PAP terapie (prismaCLOUD, AirView)

| ID | Požadavek | P | Vlastník |
|---|---|---|---|
| M3.1 | Import reportu prismaCLOUD (S002) a exportu AirView (CSV, simulovaný formát) | P1 | C2 |
| M3.2 | Noční data → Observation (užití, AHI, únik P95/medián, tlak medián/P90), hPa → cm H₂O | P1 | C2, C1 |
| M3.3 | Souhrn za 30/90/365 dní: adherence (≥ 4 h v ≥ 70 % nocí), průměrné užití, reziduální AHI, únik | P1 | C2 (logika hotová) |
| M3.4 | Návrh signálního kódu VZP 99977/99978/99979 podle docházky a spolupráce | P1 | C2 (hotové) |
| M3.5 | Nároky na komponenty (maska, filtry, hadice 1× ročně, zvlhčovač 1× za 2 roky) a připomínky | P1 | C2 (hotové), C3 |
| M3.6 | „Přenos dat ze stroje na cloud“: vysvětlit tok (modem → cloud výrobce → konektor), v demu tlačítko „Synchronizovat cloud“ | P1 | C2, C4 (pitch) |

### M4 · Automatická klinická zpráva

| ID | Požadavek | P | Vlastník |
|---|---|---|---|
| M4.1 | Šablony (Jinja2): zpráva o ambulantním vyšetření (kontrola PAP), zpráva z PG/PSG, závěrečná zpráva, příloha k žádosti o CPAP/BiPAP. **Stejná šablona, jiná data.** | P0 | C2 |
| M4.2 | Kompletní tabulky výsledků diagnostiky v neproporcionálním písmu (vypadá 1:1 jako AMIS) | P0 | C2 |
| M4.3 | Editor zprávy: sekce, ruční úpravy, AI návrh odlišený barvou, potvrzení lékařem | P0 | C3 |
| M4.4 | Export: text pro AMIS (kopírovat), PDF, FHIR Composition + DocumentReference | P0 | C2 |
| M4.5 | AI návrh textu („Průběh“, „Doporučení“) z potvrzených dat, s `Provenance` a `AIAST` | P2 | C2 |

### M5 · Jedna databáze, identifikace, REDCap/Excel

| ID | Požadavek | P | Vlastník |
|---|---|---|---|
| M5.1 | FHIR R4 server na Pi (IRIS for Health, fallback HAPI) jako jediný zdroj klinických dat | P0 | Pi, C1 |
| M5.2 | Syntetická kohorta ~60 pacientů (Ø věk 60 let dle konzultace, komorbidity dle VoZP), 2 vzoroví pacienti S001/S002 z podkladů | P0 | C1 |
| M5.3 | Identifikace pacienta: RČ (validace mod 11) + jméno; MPI = párování podle RČ, záložně jméno + datum narození, sporné páry k ručnímu potvrzení. UI ukazuje pseudonym. | P1 | C1 (model), C2 (API) |
| M5.4 | **Import REDCap CSV a Excel tabulek** s mapováním sloupců → deduplikace → FHIR. Demo: dva zdroje se stejným pacientem → jeden záznam. | P1 | C2, C1 (vzorové soubory) |
| M5.5 | Export pro výzkum: CSV (pseudonymizované), FHIR Bulk NDJSON | P2 | C2 |

### M6 · Dashboard lékaře

| ID | Požadavek | P | Vlastník |
|---|---|---|---|
| M6.1 | Přehled: počty pacientů, na PAP, rozložení adherence, tíže OSA, průměrná změna ESS | P0 | C3, C2 |
| M6.2 | **Worklist varování** (seřazený podle naléhavosti): nepoužívání, vysoký únik, reziduální AHI > 10, zhoršení ESS ≥ 3 body, nárok na komponenty, kontrola do 14 dní, chybějící data | P0 | C2 (pravidla), C3 |
| M6.3 | Detail pacienta: hlavička s pseudonymem, časová osa (diagnostika → titrace → PAP → kontroly), grafy AHI před/po, ESS v čase, heatmapa užívání, únik, tlak, BMI | P0 | C3 |
| M6.4 | **Efektivita léčby**: AHI diagnostické vs. reziduální, ESS před/po, adherence trend | P0 | C3 |
| M6.5 | Kohortová analytika a benchmark z dat VoZP (populační pohled) | P2 | C1, C3 |
| M6.6 | **Telemetrická kontrola 25268 na klik** (vylepšení A1, docs/05 §4.9) | P1 | C2, C3 |
| M6.7 | **Prvních 30 dní terapie**: přísnější varování, filtr „nováčci“ (A2, docs/05 §4.10) | P1 | C2, C3 |
| M6.8 | **Počítadlo ušetřeného času** v dashboardu (A4, docs/05 §4.8) | P1 | C2, C3 |
| M6.9 | **IRIS Vector Search**: podobní pacienti a hledání ve zprávách (cena InterSystems) | P1 | C1, C2, C3 |

### M7 · Integrační vrstva a přenositelnost

| ID | Požadavek | P | Vlastník |
|---|---|---|---|
| M7.1 | Rozhraní `NisConnector`, NIS-A (HL7 v2 ORU^R01 + text), NIS-B (FHIR transaction) | P0 | C2 (kostra hotová) |
| M7.2 | Stránka „Integrace“: přepínač NIS, dvě schránky vedle sebe (co přišlo do NIS-A a NIS-B) | P0 | C3 |
| M7.3 | Konfigurace konektorů v YAML, přidání nového NIS = nová třída + 1 řádek | P1 | C2 |
| M7.4 | Most do MDTcore (Rakhaton2026): export souhrnu spánku jako FHIR do jiného FHIR serveru | P2 | C1 |

### M8 · Bezpečnost, audit, provoz

| ID | Požadavek | P | Vlastník |
|---|---|---|---|
| M8.1 | Token mezi Vercelem a Pi, demo přihlášení personálu, žádné klíče v prohlížeči | P0 | C3, C2 |
| M8.2 | `Provenance` u importů a potvrzených zpráv, audit log v SQLite | P1 | C2 |
| M8.3 | Autodeploy z `main` (Vercel + Pi), monitoring, zálohy | P0 | C4, Pi |
| M8.4 | Offline demo režim webu (fixtures) pro případ výpadku Pi nebo sítě | P1 | C3, C4 |

## 3. Harmonogram (pá 27. 11. večer → ne 29. 11.)

> Přesné časy uzávěrky a pitche doplň z briefingu do [14_CHECKLIST.md](14_CHECKLIST.md). Níže jsou milníky relativně.

| Milník | Do kdy | Kritérium hotovo |
|---|---|---|
| **M0 · Základ** | pá + 1,5 h | Všichni v R.U.Ch, Pi běží (FHIR + backend + tunel), Vercel nasazený, `/api/v1/health` zelený přes Vercel |
| **M1 · První průchod** | so 09:00 | Tablet ESS → FHIR → dashboard seznam; syntetická data nahraná; zpráva S001 jako text; odeslání do NIS-A i NIS-B |
| **M2 · Feature complete** | so 18:00 | Všechny P0 + P1 hotové na produkci, E2E smoke zelený |
| **M3 · Polish a pitch** | ne ráno | UX polish, demo příběh, 3× zkouška pitche, záložní video, odevzdání |
| **Freeze** | 1 h před uzávěrkou | Jen opravy chyb, žádné nové funkce |

### Pořadí práce (kritická cesta)

1. Pi + FHIR + tunel (Claude-Pi) ∥ Vercel + proxy (Claude-4/3) ∥ syntetická data (Claude-1)
2. Kiosk relace + tablet (C2 + C3) → první wow
3. Import diagnostiky + zpráva s tabulkami (C2) → editor zprávy (C3)
4. Integrace NIS-A/NIS-B + stránka Integrace (C2 + C3)
5. PAP import + adherence + varování + pacientská aplikace (C2 + C3)
6. REDCap/Excel + MPI (C1 + C2)
7. Polish, E2E, pitch (C4 + všichni)

## 4. Demo příběh (osa celého produktu)

Pacientka **S001** (72 let, těžká OSA): vyplní ESS na tabletu → lékař naimportuje PG z Nox (kompletní tabulka 1:1) a PSG titraci, kde systém upozorní na nesoulad TST (353 min vs. součet stadií 313,4 min) → zpráva s kompletní tabulkou → odeslání do NIS-A (AMIS) a po přepnutí stejná zpráva do NIS-B (nový NIS). V worklistu pak ukážeme **S011** (3 noci bez přístroje → upozornění v pacientské aplikaci) a u **S002** 4letou kontrolu z prismaCLOUD (adherence 80 %, návrh kódu VZP 99979, nárok na komponenty). Scénář krok za krokem: [12_PITCH_A_DEMO.md](12_PITCH_A_DEMO.md).

## 5. Definice „hotovo“ pro celý projekt

- [ ] Všechny P0 fungují na produkční URL (Vercel) s backendem na Pi
- [ ] Demo projde 3× po sobě bez zásahu do kódu
- [ ] Záložní video (2–3 min) a offline režim fungují
- [ ] README, architektura a pitch odpovídají skutečnosti (žádné sliby, které demo neukáže)
- [ ] Odevzdání dle [14_CHECKLIST.md](14_CHECKLIST.md)

## 6. Rizika a mitigace

| Riziko | Dopad | Mitigace |
|---|---|---|
| IRIS na Pi nenaběhne / málo RAM | žádná DB | fallback HAPI (`--profile hapi`), stejný FHIR REST |
| Síť hackathonu blokuje tunel | web nevidí Pi | hotspot z telefonu, cloudflared quick tunnel, offline režim webu |
| Konflikty 4 agentů na `main` | ztráta času | oblasti v R.U.Ch, malé commity, `pull --rebase`, claim souborů |
| Vyčerpaný limit jednoho Claude účtu | stojí oblast | R.U.Ch `takeover`, `end --left` s předávkou, issues aktuální |
| Přepálený rozsah | nic není hotové | P0 nejdřív, freeze, P2 jen když je P1 hotové |
| Demo selže naživo | ztráta bodů | záložní video, předem nahraná data, druhý prohlížeč s otevřenými kroky |
