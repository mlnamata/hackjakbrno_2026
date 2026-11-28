# 21 · Otázky pro zadavatelku (MVDr. Michaela Pavlacká, FN Brno)

Sestaveno z toho, co ClinicFlow dnes umí, a z míst, kde jsme museli něco předpokládat. U každé otázky je naše **výchozí předpoklad**: když bude odpověď „ano, tak to je“, stačí odškrtnout. Odpovědi zapisujte přímo sem (sloupec „Odpověď“ v tabulkách, nebo pod otázku), potom je přeneste do kódu nebo dokumentace podle sloupce „Kam se promítne“.

Dřívější, kratší seznam je v [00_ZADANI.md](00_ZADANI.md) §4. Čísla 20 min na pacienta a 1 200 hodin ročně jsou její údaje, **neověřujeme je**.

## Kdyby bylo jen 10 minut

Tyto otázky mění nejvíc. Jsou v tabulkách níže označené ⭐.

1. Jaký je **úspěch pilotu** a kolik pacientů, tabletů a poboček má pokrýt? (A1, A2)
2. Smí nemocnice posílat pacientům **SMS** a jak se získává souhlas? Má nemocnice SMS bránu? (E1, E2)
3. Jsou **3 noci → SMS pacientovi a 5 nocí → zpráva lékaři** správné hranice? Kdo zprávu lékaři řeší? (E4, E5)
4. Jak se zpráva dostane do **AMIS** (kopírování textu, HL7, API) a kdo za AMIS odpovídá? (D3, D4)
5. Kdo smí zprávu **potvrdit a podepsat**? Stačí přihlášení lékaře, nebo je potřeba elektronický podpis? (B3)
6. Smí se data v pilotu zpracovávat mimo nemocniční síť (Vercel, tunel k Raspberry Pi), nebo musí vše běžet uvnitř? (H1)
7. Jak funguje **telemetrická kontrola 25268**: kdy a co se vykazuje? (F3)
8. K jakým datům z přístrojů (**AirView, prismaCLOUD, Nox**) máme v pilotu přístup a jak? (F1, F2)

## A. Pilot, provoz, úspěch

| # | Otázka | Proč se ptáme / co to změní | Náš výchozí předpoklad | Kam se promítne | Odpověď |
|---|---|---|---|---|---|
| A1 ⭐ | Co by pro vás byl **úspěch pilotu**? Jak a čím ho změříme (čas, počet zpráv, počet pacientů se zachycenou nedodržovanou terapií)? | Určuje, co v aplikaci měřit a co ukazovat | Čas na pacienta a podíl zachycených pacientů s nepoužívaným přístrojem | pitch, počítadlo času, docs/12 | |
| A2 ⭐ | Kolik pacientů, přístrojů, tabletů a poboček má pilot pokrýt? Kdy začíná a jak dlouho trvá? | Velikost nasazení, výkon, počet kiosků | 1 pracoviště, desítky pacientů, 1 až 3 tablety, Q1 2027 | nasazení, docs/03 | |
| A3 | Kdo bude aplikaci používat denně (lékaři, sestry, jiné role) a v kolik lidech? | Role, počet účtů, školení | 2 lékaři a 2 sestry | web/src/lib/auth.ts, docs/20 | |
| A4 | Kdo bude **správce** (hesla, tablety, nastavení)? Je to IT nemocnice, nebo ambulance? | Kdo dostane Nastavení a jak se mění hesla | lékař je správce | Nastavení, docs/13 | |
| A5 | Jaký je dnešní postup krok za krokem (dotazník na papír, přepis do AMIS, kontrola přístroje)? Můžeme jeden den pozorovat? | Měření úspory, odhalení kroků, které neznáme | popis z konzultace 27. 11. | docs/12 §3, #10 | |

## B. Role, přihlášení, podpis

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| B1 | Jaké role v ambulanci jsou? Je kromě lékaře a sestry někdo další (administrativní pracovnice, technik firmy s přístroji, studenti)? | Další role a oprávnění | lékař, sestra | auth.ts | |
| B2 | Má nemocnice **jednotné přihlášení** (AD, Entra ID, SSO), které bychom měli použít místo našich hesel? | Sdílené heslo na roli je pro pilot, ne pro provoz | demo hesla na roli, v produkci SSO | auth, docs/13 | |
| B3 ⭐ | Kdo smí zprávu **finalizovat a podepsat**? Stačí přihlášení lékaře, nebo se vyžaduje kvalifikovaný elektronický podpis nebo jiné ověření? | Podpis je právně závazný, ovlivní tok zprávy | přihlášení lékaře + záznam Provenance | reports, docs/13 | |
| B4 | Smí sestra připravit návrh zprávy a lékař ho jen potvrdí? Nebo zprávy píše jen lékař? | Dnes sestra zprávy nevidí | jen lékař | auth.ts | |
| B5 | Jak dlouho se má uchovávat auditní stopa (kdo co zobrazil a potvrdil)? | Retence, úložiště | Provenance ve FHIR bez omezení | docs/13 | |

## C. Dotazníky a tablety

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| C1 | Které **dotazníky** se dnes vyplňují kromě ESS (STOP-Bang, FOSQ, PSQI, Berlínský, jiný)? Který je nejdůležitější přidat? | Další otázky = další šablony | jen ESS | shared/fhir, tablet | |
| C2 | Je v ESS potřeba cokoli upravit proti formuláři FN Brno 4-1051/26/1? Je znění **licencované** (Mapi Research Trust) pro české použití? | Licence ESS je podmínka produkčního použití | znění podle formuláře FN | docs/05, Questionnaire | |
| C3 | Kolik **tabletů** bude, kde (čekárna, ordinace, odběrová místnost), a spravuje je někdo centrálně (MDM)? Jde o iPady? | Zamčený režim a Řízený přístup, instalace na plochu | iPad v Řízeném přístupu | docs/20, README | |
| C4 | Potřebují pacienti **jiný jazyk** (slovenština, ukrajinština, angličtina) nebo asistenci (slabozrací, kognitivní potíže, tlumočník)? | Překlady a velikost písma | jen česky, velké písmo, Ø věk 60 let | tablet | |
| C5 | Kdo měří **výšku, váhu a obvod krku**? Má se zadávat u tabletu pacientem, nebo to zapisuje sestra? Je „udaná“ váha přijatelná? | Hodnota BMI vstupuje do klinických rozhodnutí | udané pacientem, měří sestra volitelně | tablet, FHIR weight_method | |
| C6 | Má se pacientovi **ukázat výsledek** ESS na tabletu, nebo jen poděkování? | Dnes ukazujeme skóre a slovní hodnocení | ukázat, s „probere lékař“ | tablet | |
| C7 | Co když pacient dotazník nedokončí? Má se částečný uložit, nebo zahodit? | Dnes se neúplný dotazník neukládá a skóre nevzniká | zahodit | tablet | |

## D. Zprávy a nemocniční systém

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| D1 | Které **typy zpráv** píší nejčastěji (kontrola PAP, PG, PSG, titrace, závěrečná, žádost o PAP)? Máte vzory, které můžeme použít? | Šablony, pořadí v nabídce | pg, psg-titrace, kontrola PAP, závěrečná, žádost | pi/backend/app/reports | |
| D2 | Smějí zprávy obsahovat **doporučení generovaná systémem** (jen k potvrzení lékařem), nebo má být všechen text psaný lékařem? | Dnes doporučení skládá deterministický kód a AI jen navrhuje | systém navrhne, lékař potvrdí | docs/13 | |
| D3 ⭐ | Jak se zpráva dostává do **AMIS** dnes a jak chcete, aby to bylo v pilotu: kopírování textu v neproporcionálním písmu, soubor, HL7 v2, API? | Konektor NIS-A je navržen jako HL7 v2, ale zatím je jen simulace | kopírování + HL7 v2 ORU^R01 | docs/06, konektory | |
| D4 ⭐ | Kdo za AMIS a integrace odpovídá (IT nemocnice, dodavatel)? Je k dispozici testovací prostředí a integrační engine (Mirth, HealthShare)? | Bez kontaktu nenapojíme | zatím jen simulátor | docs/06 | |
| D5 | Má se zpráva ukládat i jako **PDF**? S hlavičkou nemocnice, logem, razítkem? | PDF export existuje bez hlavičky | PDF bez loga | pi/backend/app/reports/pdf.py | |
| D6 | Kam patří rodné číslo a jméno ve zprávě? Zpráva do AMIS je s plnou identitou, v aplikaci jen pseudonym. Je to v pořádku? | Jak se identita doplňuje při odeslání | v aplikaci pseudonym, ve zprávě identita z MPI | docs/05 §6, docs/13 | |

## E. Upozornění pacientům a lékaři (SMS)

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| E1 ⭐ | Smí nemocnice pacientům posílat **SMS** o jejich léčbě? Jaký je platný **souhlas** (písemný, na tabletu, při výdeji přístroje) a kdo ho eviduje? | Bez souhlasu SMS neposíláme | souhlas zadá personál v detailu pacienta | docs/19 §3 | |
| E2 ⭐ | Má nemocnice **SMS bránu** nebo jakého poskytovatele máme použít? Jaký je tvar API, přihlášení, cena, odesílatel (jméno, číslo)? | Dnes je jen simulace a obecný webhook | HTTP webhook s tokenem | sms.py, docs/19 §5 | |
| E3 | Smí text SMS obsahovat název ambulance a **telefon**? Smí zmínit léčbu („přístroj“), nebo má být zcela obecný? | Zdravotní informace v SMS | „přístroj jste X nocí nepoužil(a)…“ s telefonem ambulance | notifications.py | |
| E4 ⭐ | Jsou správné hranice: **SMS pacientovi po 3 nocích** bez použití (méně než 4 h), **zpráva lékaři po 5 nocích**? Mají být jiné, např. u nováčků v prvních 30 dnech dříve? | Prahy jsou konfigurovatelné, ale potřebujeme klinicky správný výchozí stav | 3 a 5 noci, nováčci stejně | .env, docs/19 | |
| E5 ⭐ | Kdo má **zprávu lékaři** řešit (lékař, sestra)? Do kdy? Jak se eviduje, že pacienta kontaktovali? Chcete ji i jako SMS nebo e-mail? | Dnes ji vidí jen lékař v Přehledu | lékař, bez termínu | doctor-messages | |
| E6 | V kolik hodin a které dny se SMS smí posílat (ne v noci, ne o víkendu)? | Dnes se posílají při kontrole kdykoli | 8:00 až 20:00 | notifications.py | |
| E7 | Co s pacienty **bez telefonu** nebo bez souhlasu? Má je ambulance obvolávat? Má se zobrazovat seznam „ke zavolání“? | Dnes se jen vypíše, že SMS nešla | upozornění lékaři | UI | |
| E8 | Má SMS umožnit odpověď nebo zrušení (STOP)? Kdo ji čte? | Jednosměrné SMS jsou jednodušší | jednosměrné, bez odpovědi | docs/19 | |
| E9 | Kolik upozornění za den ambulance zvládne? Nebude to záplava (u S011–S015 odešlo najednou několik zpráv)? | Řazení podle závažnosti, limity | bez limitu | notifications.py | |

## F. Data z přístrojů a vykazování

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| F1 ⭐ | K čemu máme **přístup**: AirView (ResMed), prismaCLOUD (Löwenstein), Noxturnal (Nox)? Máte účty, můžeme dostat ukázkové exporty? Existuje API od výrobců pro nemocnici? | Dnes importujeme exporty (CSV, PDF, JSON) | ruční export lékařem | importery, docs/06 | |
| F2 ⭐ | Kdo exporty stahuje, jak často a v jakém formátu? Jsou skutečně **digitální** (text), nebo skeny? | OCR skenů je záložní cesta | digitální PDF a CSV | docs/18 | |
| F3 ⭐ | **Telemetrická kontrola 25268**: kdy se smí vykázat, jak často, co musí záznam obsahovat, kdo ji potvrzuje? Kolik jich dnes vykazujete? | Karta „Telemetrie k vykázání“ je zatím jen návrh | 90 dní, ≥ 14 nocí s daty | telemetry, docs/05 §4.9 | |
| F4 | **Signální kódy VZP 99977 až 99979**: kdy se použije „dobrá spolupráce“ (adherence ≥ 70 %)? Smí je navrhovat systém? | Dnes jen návrh kódu | ≥ 70 % nocí ≥ 4 h | docs/05 §4.5 | |
| F5 | Definice **dobré adherence**: ≥ 4 h v ≥ 70 % nocí za 30 dní. Používáte ji i v nemocnici? Nebo jiné období či práh? | Všechna varování i kódy vycházejí z této definice | CMS definice | alerts.py | |
| F6 | Které parametry z přístroje vás zajímají nejvíc (reziduální AHI, únik, tlak, vlhčení)? Jsou prahy (AHI > 10, únik P95 > 24 l/min) pro vás vhodné? | Varování, grafy | prahy podle výrobců a AASM | docs/05 §4.4 | |
| F7 | **Nároky na komponenty** (maska, filtry, hadice 1× ročně, zvlhčovač 1× za 2 roky, spoluúčast 10 %, kontrola přístroje po 4 letech): jsou tato pravidla správná? Kdo hlídá, že pacient nárok vyčerpal? | Karta „nárok na komponenty“ | podle zprávy FN Brno | sleep.py | |

## G. Pacienti, identifikace, evidence

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| G1 | Podle čeho se pacient **jednoznačně identifikuje** (RČ, číslo pojištěnce, číslo v AMIS)? Jak se řeší cizinci a pacienti bez RČ? | Párování importů | RČ, záložně jméno a datum narození | mpi.py | |
| G2 | Kdo dnes vede **evidenci v REDCap a Excelu**, kolik je záznamů, a můžeme dostat anonymizovaný vzor? Má se nahradit, nebo se sjednotit? | Import a sjednocení | sjednocení, ne náhrada | evidence importy | |
| G3 | Kdo je **zdroj pravdy** o pacientovi (AMIS, REDCap, ClinicFlow)? Smí ClinicFlow zapisovat zpět do AMIS? | Směr toku dat | AMIS je zdroj, ClinicFlow čte a zapisuje zprávy | docs/04 | |
| G4 | Jak se mají **zacházet duplicity a konflikty** (např. výška 157 cm v Excelu a 158 cm v záznamu)? Rozhoduje lékař? | Dnes se konflikt ukáže a nepřepisuje | rozhoduje lékař | docs/05 | |

## H. Právo, bezpečnost, provoz

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| H1 ⭐ | Smí v pilotu data odcházet mimo nemocniční síť (web na Vercelu, tunel k Raspberry Pi)? Nebo musí vše běžet **uvnitř nemocnice** (vlastní server)? | Určuje architekturu nasazení | pilot na syntetických a anonymizovaných datech, ostře až on-prem | docs/04, docs/13 | |
| H2 | Kdo je **pověřenec pro ochranu osobních údajů** a kdo schvaluje DPIA? Jaký je proces schválení nového systému? | Čas a podmínky nasazení | FN Brno DPO | docs/13 | |
| H3 | Smí systém používat **AI** (návrh textu, extrakce ze skenů)? Smí se AI volat v cloudu, nebo jen on-prem model? S jakými daty (jen anonymizovanými)? | AI je volitelná a nikdy nezapisuje bez potvrzení | AI jen s anonymizovanými daty, jinak vypnutá | docs/13 | |
| H4 | Jaká jsou **bezpečnostní požadavky** nemocnice (pentest, certifikace, zálohy, doba obnovy po výpadku)? | Co musí být hotové před pilotem | zálohy Pi a FHIR | docs/13 | |
| H5 | Kam má patřit **datový sklad**: nemocniční FHIR server (IRIS), nebo svůj? Máte oficiální InterSystems prostředí? | Naše řešení běží na IRIS for Health | IRIS na Pi | docs/04 | |
| H6 | Jaké je **přijatelné výpadkové chování**? Při ztrátě sítě na tabletu se odpovědi ukládají v zařízení. Je to v pořádku z hlediska ochrany údajů? | Data v paměti tabletu | ano, krátce, do obnovení spojení | tablet | |

## I. Klinická pravidla

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| I1 | **AHI**: používáte hypopnoe podle kritéria 3 % nebo 4 %? Počítá se AHI z celkového záznamu, nebo z doby spánku (PG vs PSG)? | Vliv na tíži OSA | podle zdroje exportu | docs/05 §4.2 | |
| I2 | **Tíže OSA**: lehká 5 až 15, střední 15 až 30, těžká nad 30. Souhlasí s formulářem „Příloha k žádosti o CPAP/BiPAP“? | Zařazení pacienta | podle formuláře | docs/05 | |
| I3 | Kdy a jak často je **kontrola po zahájení terapie** (1 až 3 měsíce, potom ročně)? Kdo ji plánuje a kdo hlídá termíny? | Varování „blíží se kontrola“ | 14 dní předem | alerts.py | |
| I4 | Pacienti se **zhoršením ESS** o 3 a více bodů: je to klinicky správný práh? | Varování | 3 body | alerts.py | |
| I5 | Co se má **dít při nesouladu dat** v diagnostice (např. TST se nerovná součtu stadií)? Smí systém navrhnout opravu, nebo jen upozornit? | Dnes jen upozorní | jen upozornit | importy | |

## J. Demo, soutěž, co dál

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| J1 | Smíme při představení projektu ukazovat **anonymizované vzory** zpráv a exportů a logo FN Brno? | Pitch a demo pro porotu | fiktivní identity, bez loga | docs/12, docs/20 | |
| J2 | Smíme čísla z konzultace (20 min, 1 200 h, cena přístroje 35 až 100 tis. Kč) veřejně použít a uvést zdroj? | Pitch | ano, se zdrojem | docs/12 §3 | |
| J3 | Co po soutěži: je zájem o **pilot** ve FN Brno? S kým se domluvit (vedení, IT, DPO) a jaký je realistický termín? | Plán po soutěži | pilot Q1 2027 | docs/03 | |
| J4 | Komu patří **kód a výsledky** (autoři, nemocnice, licence)? | Otevřený zdroj, nebo uzavřený | otevřeně, licence dohodnout | README | |

## K. Kalendář objednávání (docs/26)
1. Jaká je ordinační doba ambulance (dnes 7:00 až 16:00 po až pá) a jsou dvě ambulance, nebo víc?
2. Jak dlouho trvá kontrola PAP, první vyšetření, nasazení polygrafu a výdej komponent? Používáme 30, 45, 30 a 20 minut.
3. Jak se objednává noc v laboratoři (nástup 19:00 až 23:00, lůžka 1 až 5)? Smí být víc nocí za sebou?
4. SMS při objednání, změně a zrušení a připomínky 3 a 1 den předem jsou zapnuté. Je to vhodné, nebo si ambulance přeje jiné časy? Jak řešit pacienty bez telefonu (volání, dopis)?
5. Kdo smí termíny rušit a přesouvat (jen lékař, i sestra)? Má se zrušení zdůvodňovat?
6. Má se kalendář synchronizovat s AMIS, nebo ho nahradí a AMIS ho jen čte?

## L. ePoukaz (docs/25 §7 a §8)
1. Které pomůcky k PAP podléhají schválení pojišťovnou? Předpokládáme přístroj ano, komponenty ne.
2. Jaká úhrada (UHR1 až UHR3) a jaký kód ZP patří maskám, filtrům, hadicím a zvlhčovači? Máme z číselníku SÚKL převzít ceny a limity?
3. Jakou odbornost a pracoviště předepisujícího uvádět? Kdo smí poukaz vystavit (jen lékař, i sestra jménem lékaře)?
4. Má se objednávka počítat od data posledního objednání, nebo od data skutečného výdeje ve výdejně? Dnes první.
5. Kdy má systém pacientovi poslat SMS o poukazu (vystavení, schválení, zamítnutí) a stačí SMS bez e-mailu?

## K. Pacientský portál (docs/28)

| # | Otázka | Proč | Předpoklad | Kam | Odpověď |
|---|---|---|---|---|---|
| K1 | Jsou hranice pro omluvené noci při nemoci správné: 14 nocí na epizodu, 30 nocí za rok, zápis nejvýš 7 dní zpětně? Uznává pojišťovna doložené omluvené noci při posuzování spolupráce? | Pacient se bojí ztráty nároku kvůli nemoci | ano, jako návrh | docs/05 §4.3b, `domain/sleep.py` | |
| K2 | Kdo odpovídá na zprávy pacientů (sestra, lékař) a v jaké lhůtě? Smí zprávy obsahovat fotky? | Zprávy v aplikaci (F2) | sestra, 2 pracovní dny, 1 fotka | docs/28 §F2 | |
| K3 | Smí nemocnice posílat pacientům e-maily a z jaké adresy (SMTP nemocnice)? | E-mailová upozornění (F3) | ano, se souhlasem, bez zdravotních údajů | docs/28 §F3 | |

## Jak odpovědi použít

1. Odškrtnout odpovědi sem a **nahradit „náš výchozí předpoklad“** tím, co řekla.
2. Odpovědi, které mění kód, zapsat jako issue (prahy → `.env`, texty SMS → `notifications.py`, role → `auth.ts`).
3. Odpovědi s právním dopadem (H1 až H3, E1, B3) před zapracováním ověřit s pověřencem nemocnice.
