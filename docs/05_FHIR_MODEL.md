# 05 · FHIR R4 datový model, ID, kódy a klinické prahy

> Vlastník: Claude-1. Změny nejdřív tady, pak `pi/backend/app/fhir/codes.py` a ohlásit `⚠️ KONTRAKT`.
> „phire“ ze zadání/konzultace = **HL7 FHIR** (vyslovuje se „fajr“).

## 1. URI a systémy

| Účel | URI |
|---|---|
| Základ lokálních artefaktů | `https://somnoflow.example.org/fhir` |
| Pseudonym pacienta (UI, ID) | `https://somnoflow.example.org/fhir/sid/pseudonym` |
| Rodné číslo (jen MPI, nikdy UI) | `https://ncez.mzcr.cz/fhir/sid/rcis` (✅ HL7 CZ Core profil `cz-rodcis-identifier` 1.1.0: `system` fixedUri, `use` official) |
| ID v REDCap / Excel evidenci | `https://somnoflow.example.org/fhir/sid/redcap-record`, `…/sid/excel-row` |
| Lokální kódy metrik spánku | `https://somnoflow.example.org/fhir/CodeSystem/sleep-metric` |
| Interpretace ESS | `https://somnoflow.example.org/fhir/CodeSystem/ess-interpretation` |
| Tíže OSA | `https://somnoflow.example.org/fhir/CodeSystem/osa-severity` |
| Varování | `https://somnoflow.example.org/fhir/CodeSystem/alert` |
| Questionnaire ESS | `https://somnoflow.example.org/fhir/Questionnaire/ess-cz` verze `1.0` |
| Diagnózy | MKN-10 `http://hl7.org/fhir/sid/icd-10` |
| Laboratoř/vitály | LOINC `http://loinc.org`, jednotky UCUM `http://unitsofmeasure.org` |
| Léky | ATC `http://www.whocc.no/atc` |
| Výkony (VZP sazebník) | `https://somnoflow.example.org/fhir/CodeSystem/vzp-vykon` (25261 PG, 25269 PSG, 25263/25265 titrace, 25266/25268 telemetrie) |
| Označení AI obsahu | `meta.security` `http://terminology.hl7.org/CodeSystem/v3-ObservationValue#AIAST` |

## 2. ID konvence (čitelné, idempotentní PUT)

| Resource | ID | Příklad |
|---|---|---|
| Patient | `S###` (demo tablet `S900`) | `S001` |
| QuestionnaireResponse (ESS) | `{pid}-ess-{yyyymmddHHMMSS}` | `S001-ess-20261127201512` |
| Observation ESS/výška/váha/BMI/krk/pas/boky/poměry/TK/TF | `{pid}-{esstotal\|height\|weight\|bmi\|neck\|waist\|hip\|whr\|whtr\|bp\|hr}-{ts}` | `S001-whr-20261127201512` |
| DiagnosticReport PG/PSG | `{pid}-{pg\|psg}-{yyyymmdd}` | `S001-pg-20261030` |
| Observation z diagnostiky | `{reportId}-{metrika}` | `S001-pg-20261030-ahi` |
| Device (PAP přístroj) | `{pid}-pap-{n}` | `S002-pap-1` |
| DeviceUseStatement | `{pid}-papuse-{n}` | `S002-papuse-1` |
| Observation noc PAP | `{pid}-papnight-{yyyymmdd}` | `S002-papnight-20261126` |
| Observation souhrn PAP (30 d) | `{pid}-papsum-{yyyymmdd}` | |
| Composition / DocumentReference zprávy | `{pid}-rep-{yyyymmdd}-{nn}` / `…-pdf`, `…-txt` | `S001-rep-20261127-01` |
| Provenance | `{targetId}-prov` | |
| Flag / DetectedIssue (varování) | `{pid}-alert-{kód-s-pomlčkou}-{yyyymmdd}` | `S001-alert-non-use-20261201` |
| Communication (notifikace pacientovi) | `{pid}-notif-{ts}` | |
| Condition | `{pid}-dg-{n}` | `S001-dg-1` |
| Encounter (proběhlá návštěva / hospitalizace) | `{pid}-enc-{yyyymmdd}` | `S001-enc-20261029` |
| Appointment (příští kontrola) | `{pid}-appt-{yyyymmdd}` | `S002-appt-20271203` |
| MedicationStatement | `{pid}-med-{n}` | `S001-med-1` |

Reference vždy `ResourceType/id`. Zápis transaction bundlem s `PUT Type/id`. Neplatné znaky v ID (`_`, mezery) nahradit `-`.

## 3. Mapování dat na FHIR

| Data | Resource | Klíčové prvky |
|---|---|---|
| Pacient | `Patient` | `identifier` pseudonym (+ RČ jen v MPI), `gender`, `birthDate` (synteticky), `meta.tag` `synthetic` |
| Dotazník ESS | `Questionnaire` (`shared/fhir/Questionnaire-ess-cz.json`) + `QuestionnaireResponse` | 8 položek `ess-1`…`ess-8`, `valueInteger` 0–3, `ess-total` |
| Skóre ESS | `Observation` | code lokální `ess-total` (LOINC kód pro ESS v LOINC neexistuje, ověřeno 27. 11., zůstává lokální), `valueInteger`, `interpretation`, `derivedFrom` → QR |
| Výška / váha / BMI | `Observation` vital-signs | LOINC `8302-2`, `29463-7`, `39156-5`; `method.text` „zváženo“ / „dotazem“ |
| Obvod krku / pasu / boků | `Observation` | lokální `neck-circ`, `waist-circ`, `hip-circ` + LOINC jako 2. coding: krk `56074-8`, pas `8280-0`; boky bez vhodného kódu (jen PhenX protokol 62409-8) |
| TK, TF | `Observation` | `85354-9` (8480-6, 8462-4), `8867-4` |
| Poměr pas/boky, pas/výška | `Observation` | lokální `waist-hip-ratio`, `waist-height-ratio`, jednotka `{ratio}`, 2 des. místa, `derivedFrom` → pas a boky / výška (výpočet `app/domain/ess.py`; bez výšky na tabletu se použije poslední výška ve FHIR) |
| Diagnóza | `Condition` | MKN-10 `G47.3`, `stage`/`note` s AHI, `evidence` → DiagnosticReport |
| PG / PSG vyšetření | `DiagnosticReport` | `code` lokální `pg`/`psg` + výkon 25261/25269, `result[]` → Observation, `conclusion`, `presentedForm` (PDF) |
| Hodnoty diagnostiky | `Observation` | lokální kódy (tab. níže), `component` pro poloha na zádech / na boku a pro počty |
| Tabulka „Přehled respiračních událostí“ | `Observation` na řádek | code = typ události, `component`: `index-total`, `index-supine`, `index-lateral`, `count` |
| Architektura spánku | `Observation` na stadium | `stage-n1`… s `component` min a % TST |
| PAP přístroj | `Device` + `DeviceUseStatement` | výrobce, model, SN, režim, tlaky (cm[H2O]) |
| Noc PAP | `Observation` | code `pap-night`, `effectiveDateTime`, `component`: `pap-usage` (h), `pap-ahi`, `pap-leak-p95`, `pap-leak-median`, `pap-pressure-median`, `pap-pressure-p90`, `pap-humidifier` |
| Souhrn adherence | `Observation` | code `pap-adherence-30d`, `valueQuantity` %, `interpretation` good/risk/poor |
| Varování | `Flag` (aktivní stav) nebo `DetectedIssue` (nesoulad dat) | `code` z CS alert, `period`; extension `…/StructureDefinition/alert-severity` (valueCode high/medium/low), `…/alert-evidence` (valueString JSON), po potvrzení `…/alert-acknowledged` (by, at, note) a Flag `inactive` / DetectedIssue `final`. Buildery: `pi/backend/app/fhir/alerts.py` |
| Notifikace pacientovi | `Communication` | `category` reminder, `payload.contentString`, `medium` app/sms |
| Návštěva | `Encounter` | `class` AMB/IMP, `type.text` „vstupní vyšetření“ / „titrace PSG“ / „kontrola PAP“, `period.start` |
| Příští kontrola | `Appointment` | `status` booked, `start`, `description`; zdroj pro `next_visit` a varování `visit_due` |
| Zpráva | `Composition` + `DocumentReference` (text/plain, PDF) | sekce dle šablony, `attester` lékař, `relatesTo` |
| Původ dat | `Provenance` | `entity` zdroj (soubor, cloud), `agent` (import, AI `Device/somnoflow-ai`, lékař verifier) |

### 3a. Záznamy aplikace ve FHIR (#82)

Všechna pacientská data jsou v IRIS přes FHIR. SQLite (`store.py`) drží jen stav aplikace: nastavení, tokeny tabletu a aplikace, outbox, rozpracované importy (před potvrzením lékařem), log upozornění, zprávy pro personál, doručenky NIS, potvrzení varování, katalog pomůcek a účty personálu.

Záznamy aplikace (`pi/backend/app/fhir/records.py`) jsou standardní resources se `subject` → Patient. K tomu nesou:
- `meta.tag` `https://somnoflow.cz/fhir/CodeSystem/app-record|<druh>`, podle kterého se hledá (`_tag`, `patient`),
- extension `https://somnoflow.cz/fhir/StructureDefinition/app-record` (`valueString`) s JSON řádkem pro UI. JSON je v ASCII (`\uXXXX`), protože IRIS odmítá znaky mimo BMP (emoji). Lidské texty v polích resource jdou přes `records.bmp`.

| Data | Resource | Druh (`tag`) | ID |
|---|---|---|---|
| Poznámka pacienta | `Basic` | `patient-note` | `note-{n}` |
| Deník, neschopenka (+ prodloužení) | `Basic` | `diary` | `diary-{n}` |
| Atribut pacienta (řidič) | `Basic` | `patient-attr` | `attr-{pid}-{klíč}` |
| Kontakt a souhlas se SMS | `Basic` | `contact` | `contact-{pid}` |
| Potvrzení návštěvy (SMS) | `Basic` | `visit-confirmation` | `vc-{termín}` |
| Koncept zprávy (podepsaná je navíc `Composition`) | `Basic` | `report` | `rep-{id zprávy}` |
| Odeslaný dotazník z tabletu | `Basic` | `kiosk-submission` | `kiosk-{n}` |
| Předkontrola před návštěvou | `QuestionnaireResponse` | `precheck` | podle `ess_bundle_resources` |
| Protokol PSG technika | `QuestionnaireResponse` | `psg-protocol` | id protokolu |
| Dokument | `DocumentReference` | `document` | id dokumentu |
| Objednávka pomůcek | `RequestGroup` → položky `DeviceRequest` `{objednávka}-{kód}` | `order` | id objednávky |
| ePoukaz | `DeviceRequest` + `identifier` `…/app-record/epoukaz` | `epoukaz` | `{pid}-epk-{n}` |
| Předpis pomůcek | `DeviceRequest` (intent order) | `prescription` | `rx-{n}` |
| Žádost pacienta o komponenty | `DeviceRequest` (intent proposal) | `component-request` | `creq-{n}` |
| Vlákno zpráv | `Task` (`for` → Patient, `owner.display`) | `message-thread` | `thread-{n}` |
| Zpráva ve vlákně | `Communication` (`partOf` → Task) | `message` | `{pid}-msg-{n}` |
| Termín v kalendáři | `Appointment` | `appointment` | id termínu |
| Pacient z příjmu NIS | `Patient` + `identifier` `…/app-record/rc-hash` | `intake` | pseudonym |

Číselné `{n}` přiděluje `store.next_seq` (stav aplikace). Výpadek IRIS: zápis vrátí 503, protože se nic nesmí tiše ztratit. Výjimkou je tablet a předkontrola, ty jdou do outboxu (D-09). Čtení vrátí poslední úspěšně načtený výsledek stejného dotazu, a když žádný není, 503. Staré řádky ze SQLite přenese při startu `app/fhir/migrate_legacy.py` (idempotentní PUT, příznak `legacy_migrated:<tabulka>`). V SQLite zůstanou jako záloha.

ponytail: řádek v extension zdvojuje část polí resource. Upgrade: mapovat pole oběma směry a extension zrušit. `DeviceRequest.requester` nesmí být Patient (IRIS 400), žádost pacienta proto nese jen `subject`.

### Lokální kódy `sleep-metric` a LOINC (ověřeno 27. 11. 2026)

Primární coding je vždy lokální `sleep-metric` (stabilní pro dotazy). LOINC se přidává jako **druhý coding** jen tam, kde významově přesně sedí (zdroj: LOINC přes NLM Clinical Tables API, loinc.org blokuje automatické dotazy): `odi` → `90567-9` Oxygen desaturation index, `rdi` → `90566-1` Respiratory disturbance index, `neck-circ` → `56074-8` Circumference Neck, `waist-circ` → `8280-0` Waist Circumference at umbilicus by Tape measure. Bez přesného LOINC (zůstává jen lokální): `ahi` (LOINC má jen obstrukční AHI `90563-8`, centrální `90564-6` a `69990-0` „24 hour“), `ess-total`, `t90`, `tst`, `sleep-efficiency`, latence, PAP metriky. Výška/váha/BMI/TK/TF (`8302-2`, `29463-7`, `39156-5`, `85354-9`, `8480-6`, `8462-4`, `8867-4`) ověřeny. Mapování je v `pi/backend/app/fhir/codes.py` (`LOINC_ALIAS`).

| Kód | Význam | Jednotka UCUM |
|---|---|---|
| `ahi` | Apnoe-hypopnoe index | `/h` |
| `odi` | Oxygen desaturation index | `/h` |
| `rdi` | Respiratory disturbance index | `/h` |
| `t90` | % času se SpO₂ < 90 % | `%` |
| `si` | Snore index (chrápání % času) | `%` |
| `spo2-mean`, `spo2-min` | průměrná / minimální SpO₂ | `%` |
| `oa-index`, `ca-index`, `ma-index`, `hypopnea-index` | indexy událostí | `/h` |
| `tst`, `trt`, `waso`, `sleep-latency`, `rem-latency` | časy | `min` |
| `sleep-efficiency` | efektivita spánku | `%` |
| `ess-total` | ESS skóre | `{score}` |
| `pap-usage` | užití za noc | `h` |
| `pap-ahi` | reziduální AHI | `/h` |
| `pap-leak-p95`, `pap-leak-median` | únik | `L/min` |
| `pap-pressure-median`, `pap-pressure-p90` | tlak | `cm[H2O]` |

## 4. Klinické prahy (deterministické, `pi/backend/app/domain/`)

### 4.1 ESS (Johns 1991)

0–5 nižší normální · 6–10 vyšší normální · 11–12 lehká · 13–15 střední · 16–24 těžká nadměrná denní spavost. Neúplný dotazník = žádné skóre. **Změna ≥ 3 body** = klinicky významná (varování `ess_worse`; MCID ESS u OSA ~2–3 body: Patel S et al., Am J Respir Crit Care Med 2018;197:961–963, PMID 28961021; Crook S et al., Thorax 2019;74:390–396, PMID 30100576 uvádí ~2 body. Práh 3 je konzervativní).

### 4.2 Tíže OSA podle AHI (formulář FN Brno „Příloha k žádosti o CPAP/BiPAP“)

Lehká AHI > 5 až 15 · střední > 15 až 30 · těžká > 30. AHI ≤ 5 = bez OSA.

### 4.3 Adherence k PAP

Užití **≥ 4 h/noc** v **≥ 70 % nocí** (běžná definice, CMS) = dobrá. 50–70 % = riziko. < 50 % = nedostatečná. Zpráva FN Brno: „Průměrná délka používání ≥ 4 h: 80 % → compliance plná“. Okno 30 dní (konfigurovatelné).

### 4.3b Omluvené noci při nemoci (docs/28 §F4)

Zdroj: rozhodnutí majitele projektu 28. 11., **NÁVRH, ověřit se zadavatelkou** (docs/21). Kód `domain/sleep.excused_nights`, testy `tests/test_sick.py`.

| Pravidlo | Hodnota |
|---|---|
| Noci v nemoci (deník pacienta, druh `nemoc`) se nepočítají do adherence (ani do jmenovatele) | max. **14 nocí** na epizodu |
| Strop omluvených nocí | **30 za 365 dní** (nad strop jen prodloužením lékařem) |
| Nemoc jde zapsat zpětně | nejvýš **7 dní** |
| Noc s užitím ≥ 4 h | počítá se normálně, nikdy se neomlouvá |
| Okno po vyřazení < 7 nocí | kategorie `insufficient` („málo dat“), `compliant` = null, kód VZP „nelze určit“ |
| Během omluvy | žádné varování `non_use`, série nepoužívání (SMS, zpráva lékaři) se přeruší |
| Epizoda > 14 nocí bez prodloužení | varování `long_sickness` (střední), lékař může prodloužit `POST /patients/{id}/sick/{id}/extend` |
| Nárok na komponenty | beze změny (podle data výdeje) |

### 4.4 Varování (worklist)

Výchozí prahy podle výrobců, AASM, ATS a Úhradového katalogu VZP (rešerše a zdroje: [18_ZJISTENO.md](18_ZJISTENO.md) §2). Všechny jsou konfigurovatelné.

| Kód | Pravidlo | Závažnost |
|---|---|---|
| `non_use` | 3 noci po sobě < 4 h nebo bez dat (v prvních 30 dnech terapie už 2 noci, §4.10) | high |
| `low_adherence` | < 70 % nocí ≥ 4 h za 30 dní (< 50 % = high) | medium / high |
| `residual_ahi` | reziduální AHI (AHI flow) > 10/h 3 noci po sobě; k posouzení, ne diagnóza | high |
| `high_leak` | ResMed: únik P95 > 24 l/min 3 noci po sobě; Löwenstein: podíl s vysokým únikem > 10 % za 7 dní | medium |
| `ess_worse` | ESS ≥ 3 body nad posledním | medium |
| `entitlement_due` | vznikl nárok na komponentu (§4.6) | low |
| `visit_due` | 1. kontrola 1–3 měsíce po zahájení PAP, pak 1× ročně (VZP); upozornit 14 dní předem | low |
| `driving_risk` | řidič (skupina B, profesionální) s těžkou OSA (AHI > 30) a nedostatečnou léčbou (`non_use`, adherence < 70 % nebo ESS ≥ 11); profesionální = high, skupina B = medium. **NÁVRH, ověřit s MVDr. Pavlackou a podle vyhlášky o zdravotní způsobilosti k řízení** ([21](21_OTAZKY_PRO_ZADAVATELKU.md)). Údaj o řízení zadá personál v detailu pacienta (`PUT /patients/{id}/driving`), nikdy automatický závěr | high / medium |
| `missing_data` | 7 dní bez dat z cloudu (AirView drží podrobná data jen 30 dní) | medium |
| `data_mismatch` | nesoulad v importu (např. TST ≠ součet stadií) | medium |

### 4.5 Signální kódy VZP (příloha FN Brno)

99977 nechodí na kontroly · 99978 chodí + není dobrá spolupráce · 99979 chodí + je dobrá spolupráce. „Dobrá spolupráce“ = adherence ≥ 70 % (návrh, potvrdit). Když chybí doklad o kontrolách (import bez přiřazeného pacienta) nebo je v okně málo dat (`insufficient`), kód je `nelze určit` a nic se nevykazuje: systém spolupráci nedomýšlí.

### 4.6 Nároky na komponenty (zpráva FN Brno)

Maska, filtry, hadice 1× ročně; zvlhčovač 1× za 2 roky; spoluúčast 10 %; kontrola přístroje po 4 letech.

### 4.8 Počítadlo ušetřeného času (vylepšení A4)

Základ: **1 pacient = 20 min administrativy, úspora 1 200 h ročně** (údaje zadavatelky MVDr. Pavlacké z konzultace, bereme je jako dané). Rozpad je náš vlastní odhad, aby počítadlo rostlo po jednotlivých krocích: dotazník ESS + antropometrie bez přepisu **5 min**, import diagnostiky (tabulky do zprávy) **8 min**, import reportu z PAP cloudu **4 min**, zpráva ze šablony **3 min** (součet 20). Počítá se z událostí v systému (QuestionnaireResponse, potvrzené importy, finalizované zprávy) × minuty. Konfigurace v `pi/backend/app/domain/time_saved.py`, předpoklady vrací API.

### 4.8b Eskalace nepoužívání (SMS a zpráva lékaři)

Série nocí < 4 h nebo bez dat od včerejška zpět: **3 noci → SMS pacientovi, 5 nocí → zpráva lékaři**, jednou za epizodu. Podrobně [19_UPOZORNENI_SMS.md](19_UPOZORNENI_SMS.md).

### 4.9 Telemetrická kontrola 25268 (vylepšení A1)

Kandidát: pacient na PAP s daty z cloudu za posledních ≥ 14 nocí a bez záznamu telemetrické kontroly v aktuálním období. Systém připraví souhrn (adherence, AHI, únik, tlak, varování) a po potvrzení lékařem uloží záznam (Composition + `Procedure` s kódem výkonu 25268). **Podmínky vykázání výkonu 25268 (frekvence, odbornost, povinný obsah záznamu) ověřit v sazebníku / u MVDr. Pavlacké**, než je ukážeme jako hotové.

### 4.10 Prvních 30 dní terapie (vylepšení A2)

Pacient v prvních 30 dnech od výdeje přístroje (`DeviceUseStatement.timingPeriod.start`): varování `non_use` už po **2 nocích po sobě < 4 h**, filtr „nováčci“ v dashboardu, týdenní souhrn. Po 30 dnech platí standardní pravidla §4.4.

### 4.7 Jednotky

1 hPa = 1,01972 cm H₂O. Ukládej `cm[H2O]`, zdrojovou hodnotu a jednotku zachovej v `note`/Provenance.

## 5. Syntetická data (`scripts/generate_synthetic.py`)

- ✅ hotovo: `scripts/generate_synthetic.py` (65 pacientů, 10 563 resources, ověřená referenční integrita). `S010`–`S069` + `S001`, `S002` přesně z `data/extrahovano/` + `S900` (demo tablet vzniká za běhu). Příběhy: `S011`–`S015` přestávají používat přístroj, `S016`–`S017` únik, `S018` rostoucí AHI, `S019` 9 dní bez dat, `S020`–`S022` nárok na komponenty.
- Každý pacient s OSA má data ke **všem dokumentům z PDF 02** (#80), aby šablony zpráv (`pg`, `psg-titrace`, `zadost-pap`) vyšly kompletní:
  - **PG** (všichni): metriky AHI, ODI, T90, SI, SpO2 + `oa-index`, `ma-index`, `ca-index`, `hypopnea-index` a plné tabulky „Přehled respiračních událostí“ a „Saturace a tepová frekvence“ jako `Observation` `{rid}-{tabulka}-{n}` v `DiagnosticReport.result` (stejný tvar jako import z Noxu; indexy podle polohy má ~70 % pacientů, jinde prázdné jako u S001). Závěr ve stylu PDF (tíže OSA, ronchopatie při SI > 15 %, ESS, obvod krku).
  - **PSG titrace** (pacienti s PAP): TRT, efektivita, latence, WASO, ODI, T90, SpO2, tabulky „Architektura spánku“ (součet stadií = TST) a „Respirační události na terapii“; `Device.property` nově končí vlastností `Maska` (režim zůstává `property[0]`), při titraci nová antropometrie (obvod pasu a boků, poměry) a vitály.
  - **Vitály a anamnéza**: tlak a tep při příjmu k PG (`{pid}-bp-…`, `{pid}-hr-…`), kouření (`{pid}-smoking-…`, LOINC 72166-2, SNOMED), alergie (`AllergyIntolerance`, ~25 %), medikace (`MedicationStatement` podle I10/E11/I48 a nových komorbidit K21.9, E78.0, E79.0). Řízení vozidla a alkohol jsou jen v textu zprávy.
  - **Dokumenty** (`DocumentReference`, text/plain, bez jmen lékařů i pacienta): `Závěrečná zpráva – hospitalizace k polygrafii` (den po PG), `Závěrečná zpráva – titrace PAP` (den před výdejem) a `ORL vyšetření` (`{pid}-orl-{datum}`; ~85 % pacientů s PAP a ~40 % bez PAP, jinak v žádosti o PAP chybí ORL).
  - **S001** 1:1 z `data/extrahovano/` včetně nesouladu TST 353 min vs. součet stadií 313,4 min (záměrné demo) a bez ORL; **S002** má navíc PG (1. 9. 2022) a titraci (14. 11. 2022, CPAP 7 cm H2O) vymyšlené v souladu se zprávou o kontrole. Nová data berou náhodu z `random.Random(f"{pid}-reports")`, takže původní hodnoty kohorty zůstaly beze změny. Mimo rozsah zůstává noční protokol technika PSG (aplikace ho čte ze sqlite) a pacienti NIV S080–S082.
- Věk Ø 60 let (konzultace FN Brno; VoZP má Ø 51,5, protože je mladší a mužská populace), muži ~65 %.
- Komorbidity podle VoZP: hypertenze ~64 %, DM2 ~27 %, obezita ~11 %, FS ~8 %.
- AHI: mix lehká/střední/těžká, PAP u středních a těžkých; noční data 90 dní, S002 365 dní (sedí s jeho reportem prismaCLOUD: 291 nocí ≥ 4 h = 79,7 %), S001 od výdeje přístroje 12. 11. 2026.
- Příběhy pro demo: 5 pacientů se zhoršující se adherencí, 2 s vysokým únikem, 1 s rostoucím reziduálním AHI, 3 s nárokem na komponenty, 1 s chybějícími daty.
- Všechny resources mají `meta.tag` `https://somnoflow.example.org/fhir/tag#synthetic`. Jména a RČ jen syntetická a **RČ záměrně s neplatnou kontrolní číslicí**, aby nemohlo patřit skutečné osobě (validátor to označí „syntetické“).

## 6. MPI: identifikace a sjednocení (REDCap / Excel / NIS)

1. **RČ** (normalizace: bez lomítka a mezer; validace délky 9/10 číslic a platného data narození; kontrola mod 11 rozliší `valid` vs. `synthetic` u fiktivních RČ, ale párování neblokuje) → shoda = stejný pacient.
2. Bez RČ: **příjmení + jméno + datum narození** (bez diakritiky, case-insensitive) → shoda s jistotou 0,9.
3. Jen jméno nebo sporné hodnoty → **ruční potvrzení** v UI (nikdy automaticky).
4. Konflikty hodnot mezi zdroji (např. jiná výška) ukázat jako `data_mismatch`, zdroj každé hodnoty v `Provenance`.
