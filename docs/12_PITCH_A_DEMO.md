# 12 · Pitch a demo

> Vlastník: Claude-4 + člověk. Délka pitche **doplň z briefingu** (plánujeme 4:00 + 1 min rezerva). Deck: `pitch/`.

## 1. Struktura pitche (4:00)

| Čas | Slide / akce | Obsah (mluvené) |
|---|---|---|
| 0:00–0:30 | **Problém** | „Paní S001 vyplní dotazník na papír, sestra ho přepíše. Technik vloží výsledky jako text. Data z přístroje se tisknou. **20 minut na pacienta, 1 200 hodin ročně.** A přístroj za 35–100 tisíc často leží ve skříni a nikdo to neví.“ |
| 0:30–0:45 | **Řešení** | SomnoFlow: jeden datový tok, nezávislý na NIS, na otevřeném standardu FHIR. |
| 0:45–1:15 | **Demo 1: tablet** | QR na plátně → porotci vyplní ESS na telefonu → skóre a BMI → přepnout na dashboard, odpovědi naskakují. |
| 1:15–2:00 | **Demo 2: diagnostika → zpráva** | import Nox S001 → kompletní tabulka → **varování: TST nesedí se součtem stadií (skutečný nesoulad v podkladech FN Brno)** → zpráva podle šablony → „Kopírovat do AMIS“. |
| 2:00–2:40 | **Demo 3: PAP terapie** | worklist: S0xx 3 noci bez přístroje, pacient už dostal upozornění v aplikaci (ukázat telefon) → detail: grafy efektivity (AHI 38,8 → 0,1, ESS, adherence) → návrh kódu VZP, nárok na zvlhčovač. |
| 2:40–3:10 | **Demo 4: přenositelnost** | `/integrace`: odeslat do NIS-A (HL7 v2) → přepnout → stejná zpráva do NIS-B (FHIR). „Až FN Brno vymění AMIS, vyměníme jeden konektor.“ |
| 3:10–3:40 | **Dopad** | 20 min → ~2 min/pacienta; VoZP: 29,9 % pacientů bez aktivity ve 2. roce, 13,8–39,3 mil. Kč v přístrojích jen u VoZP kohorty; telemetrická kontrola (25268) je hrazená, SomnoFlow ji připraví. |
| 3:40–4:00 | **Proč my / další krok** | běží na Raspberry Pi on-prem (zvednout), FHIR na InterSystems IRIS, kompatibilní s dalšími projekty (MDTcore); „pilot ve Spánkovém centru FN Brno v Q1 2027“. |

Na jednom slidu **checklist slidu 5** (4 body ✓) a **checklist konzultace** (varování ✓, pacientská aplikace ✓, REDCap/Excel ✓, RČ/jméno ✓, stejná šablona ✓).

## 2. Demo: příprava

- [ ] Data nahraná (seed), S001 bez importu Nox (import naživo), S0xx s pěti nocemi nepoužívání.
- [ ] Prohlížeč 1 (projektor): dashboard přihlášený, záložky v pořadí demo kroků, zoom 125 %.
- [ ] Telefon (pacientská aplikace S0xx) zrcadlený nebo screenshot na slidu.
- [ ] QR kód s demo tokenem na slidu (vede na `/dotaznik/demo`).
- [ ] Soubor `nox_S001_pg.json` na ploše pro upload.
- [ ] Záložní video (2–3 min) v decku a offline režim (`NEXT_PUBLIC_DEMO_OFFLINE=1` build na notebooku).
- [ ] Hotspot z telefonu, HDMI/USB-C redukce, nabíječky, Pi na stole (pro „zvednutí“) + napájení.

## 3. Čísla do pitche (každé se zdrojem)

| Číslo | Zdroj |
|---|---|
| 20 min administrativy na pacienta, 1 200 h/rok | konzultace FN Brno 27. 11. 2026 |
| přístroj 35–100 tis. Kč | konzultace FN Brno |
| Ø věk pacientů 60 let | konzultace FN Brno |
| 4 263 pacientů, 32,6 % s přístrojem, medián 85 dní k přístroji | data VoZP ([15](15_DATA_VOZP.md)) |
| 29,9 % bez příslušenství i telemetrie ve 2. roce (proxy přerušení terapie) | data VoZP |
| 393 přístrojů × 35–100 tis. = 13,8–39,3 mil. Kč | výpočet z výše uvedeného, říkat „až“ a „proxy“ |
| hypertenze 63,5 %, DM 26,5 % u pacientů po spánkové diagnostice | data VoZP |
| ~2 min místo 20 min | **změřit** (Claude-4: stopky papír vs. SomnoFlow) |

## 4. Mluvené zásady

- Mluví člověk, jeden hlas, česky, žádné zkratky bez vysvětlení (PAP, AHI jednou vysvětlit).
- Nikdy „AI diagnostikuje“. Říkat „systém připraví, lékař potvrdí“.
- Při výpadku: „Tady je záznam z dnešního rána“ → video, nepanikařit.

## 5. Otázky poroty (připravené odpovědi)

| Otázka | Odpověď |
|---|---|
| Jak se napojíte na skutečný AMIS? | Přes konektor NIS-A (HL7 v2 je standard, který AMIS i integrační engine FN umí). Konektor je jedna třída, ukázali jsme výměnu za FHIR NIS. |
| A na AirView/prismaCLOUD? | Dnes import exportu, který lékař stahuje stejně. V produkci partnerské API výrobců. Konektor má stejné rozhraní. |
| GDPR? | Běží on-prem (Pi = server v nemocnici), UI jen pseudonymy, RČ jen v MPI, audit Provenance, žádná data do cloudu. AI vypnutelná, v demu jen syntetická data. |
| Je to zdravotnický prostředek? | Výpočty (ESS, adherence) a varování jsou podpora administrativy a sledování. Bez diagnostických závěrů. Pro produkci posouzení dle MDR, pravidla jsou deterministická a testovaná. |
| Proč FHIR a ne vlastní DB? | Otevřený standard, přenositelnost mezi NIS i centry, výzkumný export, kompatibilita (ukázali jsme most do jiného systému). |
| Kolik to stojí provozovat? | Pi/VM v nemocnici, open-source komponenty, IRIS Community nebo HAPI. Hlavní náklad je integrace konektorů. |
| Co AI? | Jen tam, kde šetří čas a lékař kontroluje: extrakce ze skenů a návrh textu zprávy. Klinické výpočty dělá ověřený kód. |
| Jak víte, že pacient přístroj nepoužívá? | Data z cloudu přístroje noc po noci, pravidlo 3 noci < 4 h, upozornění pacientovi i lékaři. |
| Další centra? | Konektory + šablony zpráv jako konfigurace. Jiné centrum = jiný konektor NIS, stejné jádro. |
