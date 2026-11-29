# 01 · Pitch: 21 stran za 3 minuty

> Struktura podle zadání člověka (poznámky ke stranám 1–21). Mluvený text je **návrh** k úpravě. Kde je „(dodá člověk)“, agent nic nevymýšlí.
>
> **Revize 29. 11.:** akt 2 nově pokrývá všechny 4 body, které zadavatelka chce na hackathonu vidět (zadání, slide 5: dotazník na tabletu, databáze a dashboard, automatická zpráva s kompletní tabulkou výsledků, dva NIS přes vyměnitelné konektory). Pomůcky, složka pacienta a výzkum jdou do rychlé montáže na straně 17. Chat s přílohou (fotka) na straně 14. Tým „Korex“ potvrzen.
> Rozpočet: 180 s, v průměru ~8,5 s na stranu. Rychlé „úderné“ strany mají 4–5 s, strany s videem 10–12 s.

## Dramaturgie

1. **Akt 1 (0:00–0:39), „Dnes → Ode dnes“:** problém, kdo jsme, první video. Končí falešným koncem („Děkuji za pozornost… nebo ještě chvilku?“).
2. **Akt 2 (0:39–1:15), „Co dalšího umí“:** tři rychlé klipy přesně podle zadání FN Brno: výsledky vyšetření bez přepisu (import → výsledkový list s kompletní tabulkou), zpráva a dva nemocniční systémy, léčba doma (upozornění + aplikace pacienta).
3. **Akt 3 (1:15–2:18), „Je to dost?“:** zlom a osobní příběh (diabetes, WhatsApp, domlouvání schůzky). Ukazuje, proč na tom záleží a že to nekončí u spánku.
4. **Akt 4 (2:18–3:00), „V číslech → tým → změna“:** dopad, tým, výzva, logo.

## Strany

| # | Čas | Na plátně | Mluvené (návrh) | Médium |
|---|---|---|---|---|
| 1 | 0:00–0:03 | Logo ClinicFlow na bílé, nic jiného | (ticho, nádech) | logo `logo-horizontal-light.svg` |
| 2 | 0:03–0:15 | **Dnes.** Tmavá strana: papírový dotazník ESS, vytištěný report z přístroje, šipka do AMIS. Titulek „Přepiš to a pošli pojišťovně.“ | „Dnes pacient vyplní dotazník na papír. Sestra ho přepíše. Výsledky z přístroje se vytisknou a přepíšou znovu. A pak to celé pošlete pojišťovně. 20 minut na pacienta, 1 200 hodin ročně.“ | statický obrázek (podklady FN Brno, fiktivní identita) |
| 3 | 0:15–0:25 | Logo → „Jsme **Korex**.“ → „Tohle je ClinicFlow.“ → „Co tedy měníme?“ (postupně) | „Jsme tým Korex. Tohle je ClinicFlow. Co tedy měníme?“ | logo + 3 nájezdy textu |
| 4 | 0:25–0:35 | **Ode dnes.** Úvodní video (5–10 s): tablet, rychlé vyplnění, Odeslat → Přehled → notifikace „Pacient odeslal dotazník“ | „Ode dnes to začne s námi. Pacient vyplní dotazník na tabletu, odešle, a lékař ho má v přehledu dřív, než si sedne.“ | **video Intro** ([02 §1](02_VIDEA_DO_PITCHE.md)) |
| 5 | 0:35–0:39 | „Děkuji za pozornost.“ … pauza … „nebo ještě chvilku?“ | „Děkuji za pozornost. … Nebo ještě chvilku?“ | text, 2 kroky |
| 6 | 0:39–0:51 | Klip: **Import dat** → report z Noxu → pacient přiřazen podle RČ → upozornění „TST nesedí se součtem stadií“ → Potvrdit → **výsledkový list PSG ve formě FN Brno** | „Výsledky vyšetření se nepřepisují. Nahrajete export z přístroje, systém pacienta najde podle rodného čísla, ukáže, co nesedí, a vznikne kompletní výsledkový list, stejný jako váš formulář.“ | **klip F1** |
| 7 | 0:51–1:03 | Klip: **Tvorba dokumentu** (vložit tabulku z vyšetření) → uložit → **Integrace NIS**: stejná zpráva do NIS-A (HL7 v2, dnešní AMIS) a NIS-B (FHIR) | „Zpráva se poskládá z hotových dat, s celou tabulkou. A odejde do dnešního AMIS i do budoucího systému. Výměna nemocničního systému je výměna jednoho konektoru.“ | **klip F2** |
| 8 | 1:03–1:15 | Klip: Přehled → varování **„3 noci bez přístroje“** → telefon pacienta: upozornění v aplikaci → Moje hodnoty (noční pás) | „A léčba doma: tři noci bez přístroje, pacient má upozornění v telefonu a lékař ve worklistu.“ | **klip F3** |
| 8b | po slidech funkcí | **„AI navrhuje. Lékař rozhoduje.“** 4 dlaždice: Zpráva (návrh textu v editoru), Chat (návrh odpovědi pacientovi), Skeny a fotky (OCR, data k potvrzení), Vyhledávání (podobní pacienti, IRIS Vector Search) | „AI jen tam, kde šetří čas, pokaždé rozhoduje lékař. Výpočty dělá ověřený kód a do AI nejde jméno ani rodné číslo.“ | text, AI fialová |
| 9 | 1:15–1:20 | Velká otázka: „**Je to dost?**“ | „Ta pravěká otázka: je to dost?“ | text |
| 10 | 1:20–1:25 | „Time is clicking.“ (tikající kurzor/hodiny, klikání myší) | „Time is clicking.“ | text + krátká animace (volitelně) |
| 4b | — | **Kdy varovat, určíte vy.** Nastavitelné prahy: SMS pacientovi po 3 nocích, zpráva lékaři po 5 nocích, adherence < 70 %, reziduální AHI > 10/h, únik masky > 24 l/min | „A kdy má systém varovat? To určíte vy. Výchozí hodnoty máme podle výrobců a AASM, každé pracoviště si je nastaví podle sebe. Systém hlídá, lékař rozhoduje.“ | seznam prahů s editovatelnými hodnotami (za slidem Upozornění) |
| 11 | 1:25–1:30 | **Procitnutí.** Tmavá strana | „Procitnutí.“ | text |
| 12 | 1:30–1:38 | „Řeším svoje problémy.“ | (dodá člověk) | foto / text |
| 13 | 1:38–1:46 | „2 roky s diabetem 1. typu.“ | (dodá člověk) | foto / text |
| 14 | 1:46–1:58 | WhatsApp se sestřičkami → **Zprávy s pacientem** v ClinicFlow: pacient pošle fotku, sestra odpoví s PDF, obojí je ve složce pacienta | (dodá člověk) + „V ClinicFlow píše pacient sestře přímo, i s fotkou, s ověřenou identitou, ne přes WhatsApp. A všechno zůstane ve složce pacienta.“ | screenshot chatu (vymyšlený) → **klip F4** |
| 15 | 1:58–2:08 | Domluvení schůzky → **Kalendář** | „Domluvit kontrolu? Kalendář s výběrem pacienta, bez telefonování.“ | **klip F5** |
| 16 | 2:08–2:18 | Shrnutí: spánková apnoe + diabetes | „Spánková apnoe a diabetes jdou ruku v ruce: u pacientů po spánkové diagnostice má diabetes 26,5 % a vysoký tlak 63,5 % (data VoZP).“ (obecně „diabetes“, data jsou 2. typ) | 2 velká čísla |
| 17 | 2:18–2:24 | „Tím to ale nekončí.“ Rychlá montáž (po 2 s): **Pomůcky a ePoukazy** → **Složka pacienta** → **Výzkum a kohorty**, přes ni schéma modulů: spánek → diabetes → další chronická onemocnění | „Tím to ale nekončí. Pomůcky, složka pacienta, výzkum. Stejné jádro, jiný modul, jiný nemocniční systém.“ | **klip F6** (montáž) + schéma |
| 18 | 2:24–2:36 | **V číslech** (3–4 čísla max) | „20 minut na pacienta. 1 200 hodin ročně. Přístroj za 35 až 100 tisíc, který u 29,9 % pacientů ve 2. roce leží ve skříni.“ | velká čísla se zdrojem v rohu |
| 17b | — | **Kdo je léčí?** ≈ 6 000 lékařů (52 spánkových laboratoří, ≈ 500 diabetologických ambulancí, 5 378 praktických lékařů) → [klik] **× 2 = ≈ 12 000** | „Kdo ty pacienty léčí? Dohromady zhruba 6 000 lékařů. A víc jich nepřibude. ClinicFlow jim ale vrátí čas: lékařů bude pořád stejně, času na pacienty dvakrát tolik. Jako by jich bylo 12 000.“ | velké číslo, 2 kroky; zdroje Deník.cz, ÚZIS, ČSÚ/ÚZIS 2024 (počet pracovišť ≈ nejméně tolik lékařů) |
| 17c | — | **Citace:** „Podle mého odhadu dokáže tato aplikace ušetřit až 60 % času lékaře.“ prof. MUDr. Ondřej Ludka, Ph.D., FESC | (přečíst citaci) „Stejně lékařů. Dvakrát víc času na pacienty.“ | citace |
| 18b | 2:36–2:42 | **Ready na pilot. Pilot? Můžeme.** Chybí jen to nejdůležitější: **data.** Nemocnice (AMIS) + firmy s přístroji (AirView, prismaCLOUD, Noxturnal) | „Aplikace je ready na pilot: běží, data ukládá ve FHIR a konektory jsou připravené. Chybí nám už jen to nejdůležitější, a to jsou data. Ta leží v systémech nemocnic a u firem, které dodávají přístroje. Proto potřebujeme přístupy do jejich databází a systémů. Dejte nám je a jdeme do pilotu.“ | text + 4 dlaždice ve 2 skupinách |
| 19 | 2:36–2:44 | **Náš tým** (fotky, jména, role; „onemocnění“) | (dodá člověk) | fotky týmu |
| 20 | 2:44–2:52 | „Je čas na změnu.“ → „Mám to.“ | „Je čas na změnu. … Mám to.“ | text, 2 kroky |
| 21 | 2:52–3:00 | „Tohle byl ClinicFlow.“ + logo + QR na YouTube video a `/demo` | „Tohle byl ClinicFlow. Vyzkoušejte si ho, QR je na plátně.“ | logo + 2 QR |

## Čísla na stranách (jen se zdrojem, viz docs/12 §3)

| Číslo | Strana | Zdroj |
|---|---|---|
| 20 min / pacient, 1 200 h / rok | 2, 18 | konzultace FN Brno 27. 11. |
| přístroj 35–100 tis. Kč | 18 | konzultace FN Brno |
| 29,9 % bez aktivity ve 2. roce | 18 | data VoZP (proxy přerušení terapie) |
| DM 26,5 %, hypertenze 63,5 % | 16 | data VoZP |

Pozor: diabetes ve VoZP datech i v syntetických pacientech je **2. typu** (E11). Příběh na straně 13 mluví o 1. typu. Na straně 16 proto formulovat obecně „diabetes“ (už upraveno).

## Pokrytí zadání FN Brno (slide 5 jejich prezentace)

| Co chtějí vidět | Kde v pitchi |
|---|---|
| 1. Dotazník na tabletu s výpočtem skóre | strana 4 (úvodní video) |
| 2. Databáze a dashboard | strany 4 a 8 (Přehled, worklist), 17 (výzkum) |
| 3. Automatická zpráva s kompletní tabulkou výsledků | strany 6 a 7 |
| 4. Dva simulované NIS přes vyměnitelné konektory | strana 7 |

## Zásady přednesu

- Jeden hlas, česky. Zkratky (PAP, AHI) buď vysvětlit, nebo nepoužít.
- Videa běží samy, řečník mluví přes ně (klipy jsou bez zvuku a bez titulků, popisky jen v cinematic verzi).
- Záloha: když video nepojede, je ve stejné straně statický poslední snímek videa.
- Nácvik 3× se stopkami. Když se nevejdeme, škrtáme strany 10 a 17 (zlom zůstane díky 9 a 11).
