# 12 · Pitch a demo

> Vlastník: Claude-4 + člověk. **Pitch má 3 minuty** (rozhodnutí 27. 11.). Deck: `pitch/`.

## 1. Struktura pitche (3:00)

**Trik:** QR kód je už na **prvním slidu**. Porotci vyplní ESS na telefonu, zatímco mluvíme o problému, a v demu jejich odpovědi už „čekají“ v dashboardu.

| Čas | Slide / akce | Obsah (mluvené) |
|---|---|---|
| 0:00–0:25 | **Problém** (QR na slidu: „Vyplňte si dotazník spavosti“) | „Dotazník na papír a přepis. Výsledky vyšetření kopírované jako text. Data z přístroje vytištěná a přepsaná. **20 minut na pacienta, 1 200 hodin ročně.** A přístroj za 35–100 tisíc často leží ve skříni: u VoZP nemá ve 2. roce žádnou aktivitu 29,9 % pacientů.“ |
| 0:25–0:35 | **Řešení** + checklist slidu 5 (4 ✓) | „ClinicFlow: jeden datový tok, nezávislý na nemocničním systému, postavený na standardu FHIR.“ |
| 0:35–1:05 | **Demo 1: dotazník** | dashboard: vaše odpovědi z telefonů, skóre a BMI spočítané, **počítadlo ušetřeného času** roste; iPad v ruce = stejný dotazník pro pacienta v čekárně |
| 1:05–1:45 | **Demo 2: Nox → zpráva** | nahrát report z Noxu (S001: PG pro tabulku respiračních událostí 1:1 / PSG titrace pro **varování: TST 353 min nesedí se součtem stadií 313,4 min**) → pacient přiřazen podle RČ → zpráva podle šablony s celou tabulkou → „Kopírovat do AMIS“ |
| 1:45–2:15 | **Demo 3: přenositelnost** | odeslat do NIS-A (HL7 v2, dnešní AMIS) → přepnout → stejná zpráva do NIS-B (FHIR, budoucí NIS). „Výměna NIS = výměna jednoho konektoru.“ |
| 2:15–2:35 | **Worklist (jeden pohled)** | 3 noci bez přístroje → pacient už má upozornění v aplikaci; „telemetrie 25268 připravena k vykázání (n)“ = peníze pro nemocnici |
| 2:35–3:00 | **Dopad a další krok** | Raspberry Pi nad hlavou: „celé spánkové centrum on-prem, data neopustí nemocnici, FHIR na InterSystems IRIS“; „připraveno k pilotnímu ověření ve FN Brno v Q1 2027“ |

**Co se do 3 minut nevejde** (ukázat jen při Q&A nebo u stolu): pacientská aplikace podrobně, prvních 30 dní terapie, REDCap/Excel sjednocení, grafy efektivity léčby, Vector Search.

**InterSystems:** samostatná 60s verze pro mentory/porotu InterSystems u stolu: IRIS for Health na Pi jako FHIR server + Vector Search (podobní pacienti, hledání ve zprávách) + FHIR write-back zprávy.

## 2. Demo: příprava

> Porota si může ClinicFlow vyzkoušet sama bez hesla: [20_DEMO_POROTA.md](20_DEMO_POROTA.md) (`DEMO_MODE=1`, stránka `/demo`).

- [ ] Data nahraná (seed), S001 bez importu Nox (import naživo), S0xx s pěti nocemi nepoužívání.
- [ ] Prohlížeč 1 (projektor): dashboard přihlášený, záložky v pořadí demo kroků, zoom 125 %.
- [ ] iPad s dotazníkem v režimu **Řízený přístup** (Nastavení → Zpřístupnění → Řízený přístup), přidaný na plochu jako aplikace.
- [ ] Telefon (pacientská aplikace S0xx) zrcadlený nebo screenshot na slidu.
- [ ] QR kód s demo tokenem na slidu (vede na `/dotaznik/demo`).
- [ ] Soubory `data/vzory/nox_S001_pg.json`, `nox_S001_psg.json` (a PDF podklad S001) na ploše pro upload; před demem `touch pi/deploy/FREEZE` na Pi (zastaví autodeploy během pitche).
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
| ~2 min místo 20 min | **změřit** (Claude-4: stopky papír vs. ClinicFlow) |
| data VoZP smíme použít veřejně | potvrzeno týmem 27. 11. |

## 4. Mluvené zásady

- Mluví člověk, jeden hlas, česky, žádné zkratky bez vysvětlení (PAP, AHI jednou vysvětlit).
- Nikdy „AI diagnostikuje“. Říkat „systém připraví, lékař potvrdí“.
- Při výpadku: „Tady je záznam z dnešního rána“ → video, nepanikařit.

## 5. Otázky poroty (připravené odpovědi)

| Otázka | Odpověď |
|---|---|
| Jak se napojíte na skutečný AMIS? | Přes konektor NIS-A (HL7 v2 je standard, který AMIS i integrační engine FN umí). Konektor je jedna třída, ukázali jsme výměnu za FHIR NIS. |
| Je ePoukaz napojený na SÚKL? | Zatím ne, a to říkáme otevřeně. Máme hotový model, formulář, stavy a oběh poukazu podle manuálu AMIS*HD a ověřili jsme ho na simulátoru. Skutečné napojení na SÚKL/CÚeP vyžaduje certifikát pracoviště, to připravujeme (docs/25 §9). |
| A na AirView/prismaCLOUD? | Dnes import exportu, který lékař stahuje stejně. V produkci partnerské API výrobců. Konektor má stejné rozhraní. |
| GDPR? | Běží on-prem (Pi = server v nemocnici), UI jen pseudonymy, RČ jen v MPI, audit Provenance, žádná data do cloudu. AI vypnutelná, v demu jen syntetická data. |
| Je to zdravotnický prostředek? | Výpočty (ESS, adherence) a varování jsou podpora administrativy a sledování. Bez diagnostických závěrů. Pro produkci posouzení dle MDR, pravidla jsou deterministická a testovaná. |
| Proč FHIR a ne vlastní DB? | Otevřený standard, přenositelnost mezi NIS i centry, výzkumný export, kompatibilita (ukázali jsme most do jiného systému). |
| Kolik to stojí provozovat? | Pi/VM v nemocnici, open-source komponenty, IRIS Community nebo HAPI. Hlavní náklad je integrace konektorů. |
| Co AI? | Jen tam, kde šetří čas a lékař kontroluje: extrakce ze skenů a návrh textu zprávy. Klinické výpočty dělá ověřený kód. |
| Jak víte, že pacient přístroj nepoužívá? | Data z cloudu přístroje noc po noci, pravidlo 3 noci < 4 h, upozornění pacientovi i lékaři. |
| Další centra? | Konektory + šablony zpráv jako konfigurace. Jiné centrum = jiný konektor NIS, stejné jádro. |
