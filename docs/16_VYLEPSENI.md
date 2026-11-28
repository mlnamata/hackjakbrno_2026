# 16 · Vylepšení, která můžeme nabídnout

> Nad rámec zadání a konzultace. Každé má **hodnotu pro FN Brno**, **náročnost** (S = do 2 h, M = půl dne, L = mimo hackathon) a doporučení **postavit / ukázat jako roadmapu**. Rozhoduje člověk; schválené přidej jako issue s labelem `P2` (nebo `P1`, pokud je to quick win).

## A. Rychlé výhry (postavit na hackathonu)

| # | Vylepšení | Proč to porotu a FN Brno zaujme | Náročnost | Kdo |
|---|---|---|---|---|
| A1 | **Telemetrická kontrola 25268 „na klik“**: u pacientů s daty z cloudu systém připraví podklad a záznam pro hrazený výkon 25268 | Nemocnici to **přináší peníze**. Data VoZP: výkon je hrazený, ale má ho jen 32 % pacientů s přístrojem | S | C2 + C3 |
| A2 | **Prvních 30 dní terapie**: zpřísněné sledování nových pacientů (varování už po 2 nocích < 4 h, filtr „nováčci“ v dashboardu) | Adherence v prvních týdnech předpovídá dlouhodobé užívání; zásah v prvním měsíci je nejlevnější | S | C2 + C3 |
| A3 | **Řidiči a OSA**: příznak „řidič/profesionální řidič“ (ve zprávě S001 je kolonka „Řízení motorového vozidla: sk. B“), varování při neadherenci, podklad k posudku zdravotní způsobilosti | Bezpečnost silničního provozu, u OSA se způsobilost k řízení posuzuje; unikátní doménový detail | S | C2 + C3 |
| A4 | **Počítadlo ušetřeného času** v dashboardu („dnes ušetřeno 3 h 20 min“), počítané z importů, dotazníků a zpráv × 20 min (konzultace) | Číslo z pitche žije v aplikaci, porota ho vidí růst během dema | S | C2 + C3 |
| A5 | **Předčítání otázek na tabletu** (Web Speech API, čeština) a přepínač velkého písma | Pacienti mají Ø 60 let; přístupnost bez další ceny | S | C3 |
| A6 | **Kontrolní list před návštěvou**: jedna stránka pro lékaře (adherence, únik, AHI, ESS, nároky, co probrat), tisk/PDF | Kontrola PAP zabere méně času, sestra ho připraví den předem | S | C2 + C3 |
| A7 | **Poradce při úniku z masky** v pacientské aplikaci: při vysokém úniku krátké tipy a nabídka konzultace typu masky | Řeší nejčastější důvod opuštění terapie a pacient nemusí volat | S | C3 |

## B. Silné bonusy (postavit, pokud jsou P0 a P1 hotové)

| # | Vylepšení | Proč | Náročnost | Kdo |
|---|---|---|---|---|
| B1 | **Prioritizace čekací listiny** (ESS + STOP-BANG + profesní řidič + komorbidity) → kdo má jít na PG dřív | Data VoZP: medián 85 dní od diagnostiky k přístroji; pořadí podle rizika místo data | M | C1 + C2 + C3 |
| B2 | **IRIS Vector Search: „najdi podobné pacienty / hledej ve zprávách“** (sémantické hledání ve volném textu zpráv) | Míří přímo na **InterSystems cenu** (GenAI + FHIR na IRIS), užitečné pro výzkum | M | C1 + C2 |
| B3 | **Návrh fixního tlaku po APAP** (z P90 tlaku za 14 dní, jen jako návrh lékaři) | Běžná klinická praxe, šetří titrační noc; deterministický výpočet | M | C2 |
| B4 | **Vícejazyčný dotazník** (angličtina, ukrajinština) | Brno má velkou ukrajinskou komunitu; pozor na licenci překladů ESS | S–M | C3 |
| B5 | **Souhlas pacienta na tabletu** (GDPR, kontakt SMS/e-mail) jako `Consent` ve FHIR | Splní podmínku pro upozornění o nepoužívání, porota ocení | S | C2 + C3 |
| B6 | **Předvyplnění poukazu na komponenty** (maska, filtry, zvlhčovač) při vzniku nároku (návaznost na ePoukaz, ověřit) | Ve zprávě S002 se poukazy vypisují ručně | S | C2 |

## C. Roadmapa (jen do pitche, ne stavět)

| # | Vylepšení | Proč |
|---|---|---|
| C1 | **SMART on FHIR**: spuštění ClinicFlow přímo z nového NIS (kontext pacienta bez nového přihlašování) | Nejčistší cesta k integraci do budoucího NIS FN Brno |
| C2 | **Napojení na API výrobců** (ResMed AirView, Löwenstein prismaCLOUD) místo importu souborů | Plně automatický přenos „ze stroje přes cloud do zprávy“ |
| C3 | **Multicentrický benchmark**: anonymní agregáty mezi spánkovými centry (jiný NIS = jiný konektor) | Zadání chce nasazení i v dalších centrech |
| C4 | **IPS / EHDS export** (International Patient Summary) | Evropský kontext sdílení dat |
| C5 | **Predikce rizika přerušení terapie** z prvních 14 nocí (výzkum, validace na datech centra) | Až po klinické validaci; dnes jen deterministická pravidla |
| C6 | **Pojišťovna jako partner**: data VoZP ukazují, kolik přístrojů se nepoužívá; sdílený přehled adherence | Úspora pro pojišťovnu = argument pro financování pilotu |

## Rozhodnutí týmu (27. 11.)

Stavíme **A1 (telemetrie 25268), A2 (prvních 30 dní), A4 (počítadlo času)** a kvůli ceně InterSystems **B2 (IRIS Vector Search)**. Ostatní jen do pitche.

## Doporučení

Postavit **A1, A2, A4, A5** (dohromady asi 6 hodin práce týmu) a **B2**, pokud cílíme na InterSystems cenu. A3 a A6 přidat, když zbude čas. C jen jako jeden slide „Co dál“.
