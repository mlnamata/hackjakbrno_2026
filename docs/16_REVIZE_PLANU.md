# 16 · Revize zadání a plánu (27. 11. 2026)

Nezávislá kontrola zadání, plánu (docs 00–15) a kostry kódu. Seřazeno podle naléhavosti. U každého bodu je, kde to je, a co s tím.

> **Stav oprav:** revize byla přerušena v půlce. V pracovním stromu jsou **necommitnuté a po úpravě neotestované** změny v `pi/backend/` (viz §6). Buď je dokončit a pustit `pytest`, nebo zahodit: `git checkout -- pi/backend`.

## 1. Udělat hned (dnes večer)

| # | Problém | Kde | Co s tím |
|---|---|---|---|
| 1.1 | **Původní PDF se skutečným jménem a RČ pacientky je pořád v historii gitu** veřejného repa. Commit `2a75340` obsahuje `02_Diagnostika…ANONYMIZOVANO.pdf`, o kterém `00_ZADANI.md` říká, že měl na str. 1 nezačerněné údaje. Commit `b29e0ee` ho jen nahradil, historie zůstala. Kopie je i ve větvích `backup/*`. | `git log --all -- data/zadani` | Nejčistší: smazat repo na GitHubu a nahrát znovu s čistou historií (jsou jen 3 commity). Jinak `git filter-repo` + force push + žádost na GitHub Support o smazání cache. Je to výjimka z pravidla „nikdy force push“, rozhoduje člověk. |
| 1.2 | **Únik v podkladech nahlásit organizátorům soukromě.** Originál mají i ostatní týmy. Strategie (`02`, řádek „Zodpovědnost“) to naopak chce ukázat porotě jako náš bod. Tím bychom veřejně shodili zadavatelku, která je náš hlavní spojenec. | `02_STRATEGIE_VYHRY.md` | Říct MVDr. Pavlacké mezi čtyřma očima, z pitche vyškrtnout. |
| 1.3 | **Proxy na Vercelu zpřístupňuje celé API komukoli.** Přidá Bearer token ke každé cestě a metodě, nekontroluje přihlášení ani seznam povolených cest. Kdo zná URL webu, přečte `/api/v1/patients`. Přihlášení personálu zatím neexistuje. | `web/src/app/api/[...path]/route.ts:37,66-80` | Veřejně pustit jen `health`, `kiosk/sessions/{token}`, `…/submit`, `patient-app/{token}/*`. Vše ostatní jen s cookie personálu. Kontrolovat až **výslednou** `target.pathname`, jinak jde seznam obejít přes `..`. |
| 1.4 | **Backend má vypnutou autentizaci, když chybí `API_TOKEN`.** Výchozí hodnota je prázdná a `pi/deploy/.env.example` ji má také prázdnou. Zapomenutý krok na Pi = otevřené API přes Funnel. | `pi/backend/app/auth.py:11` | Prázdný token → 503 (rozpracováno, §6). |

## 2. Díry v návrhu (nedomyšlené věci)

**2.1 Není jak založit nového pacienta.** Kontrakt nemá `POST /patients`. Relaci na tabletu jde vytvořit jen pro pacienta, který už existuje (seed nebo import). Přitom hlavní bolest ze zadání je papírová hlavička dotazníku (jméno, RČ, pojišťovna, adresa) a její přepis.

**2.2 Konektory NIS jsou jen jednosměrné (ven).** `NisConnector` umí jen `send_report`. Zadání ale chce i směr dovnitř: demografie pacienta a „laboratorní i klinická data z AMIS“. Laboratorní data v plánu nejsou vůbec. Návrh: `fetch_patient(rc)` v rozhraní konektoru (NIS-A: HL7 v2 dotaz, NIS-B: `GET Patient?identifier=`). Demo přenositelnosti pak ukáže oba směry.

**2.3 Pseudonym místo jména nejde dohromady s klinickým provozem.**
- HL7 zpráva do AMIS má v PID jen `S001` (`nis_a_hl7v2.py:33`). NIS podle pseudonymu zprávu k pacientovi nezařadí, potřebuje RČ.
- Lékař pacienta podle `S001 · žena · 72 let` nepozná. Konzultace výslovně chtěla „identifikace: RČ / jméno“.
- Není řečeno, kde MPI s RČ fyzicky leží (FHIR `Patient.identifier`, nebo SQLite?).
- Doporučení: personál vidí jméno a maskované RČ, na projektoru „režim prezentace“ s pseudonymem, výzkumný export pseudonymizovaný. Vyžaduje úpravu pravidla v `AGENTS.md` §3, rozhoduje člověk.

**2.4 Tablet neověří, že ho drží správný pacient.** „Tablet nepíše jméno ani RČ“ → záměna pacienta se nepozná. Stačí úvodní obrazovka „Jste paní A. H., ročník 1954?“.

**2.5 Živé demo s porotou není navržené.**
- QR vede na jeden sdílený token `demo` a pacienta `S900`, ale M1.1 slibuje jednorázový token.
- Všechny odpovědi jdou na jednoho pacienta. ID mají rozlišení na sekundy, dva porotci ve stejné sekundě si záznam přepíšou (`fhir/resources.py:12`).
- Porotci mají zadat výšku a váhu před ostatními a jejich skóre se promítne. Ukazovat jen počet a průměr, antropometrii v režimu poroty vynechat.
- Kontrakt nemá kde „živý počet odpovědí“ vrátit a neříká, jak se dashboard obnovuje.
- V pitchi je na to 30 s (0:45–1:15). Osm otázek po jedné na obrazovku se za tu dobu nestihne. QR dát na úvodní slide, výsledek ukázat až ke konci.
- Veřejný zápis do databáze bez limitu počtu požadavků.

**2.6 Pacientská aplikace nemá kde vzniknout.** Existují jen `GET /patient-app/{token}/…`. Chybí endpoint, který token vydá, jeho platnost a zneplatnění.

**2.7 Varování nemají životní cyklus.**
- ID `{pid}-alert-{kód}-{datum}` → trvající stav vyrobí každý den nové varování, potvrzené se druhý den vrátí.
- Není řečeno, kdy se pravidla vyhodnocují, kdy se varování samo uzavře a že pacient má dostat upozornění jednou za epizodu.
- **`non_use` počítá i noci „bez dat“.** Výpadek modemu na 3 dny = pacient dostane obvinění, že přístroj nepoužívá. Zároveň se to překrývá s `missing_data`. Bez dat ≠ nepoužívá.
- Příklad ID `S001-alert-non_use-…` obsahuje podtržítko, které FHIR ID nepovoluje (a `05` §2 to o řádek níž sám zakazuje).

**2.8 Demo data zestárnou do neděle.** Generátor má `TODAY = 27. 11.` natvrdo, noční data končí 26. 11. V den pitche (29. 11.) budou všem pacientům chybět 2 noci. **S002, vzorový „compliance plná“ pacient, má data jen do 15. 11.**, takže v neděli bude mít 14 dní bez dat a vyskočí u něj varování. Řešení: noční data generovat do 28. 11. (jen přidá noci, ostatní ID se nezmění) a S002 protáhnout do stejného dne.

**2.9 Demo nejde opakovat.** Plán chce „3× po sobě bez zásahu“, ale chybí reset: potvrzená varování, vytvořené zprávy, odpovědi na S900. Navíc `12` §2 chce „S001 bez importu Nox“, ale seed PG i PSG pro S001 nahrává. Potřeba `POST /demo/reset` nebo skript.

**2.10 „PDF → FHIR“ z konzultace má prioritu P2.** Zadavatel to jmenoval výslovně. Plán místo toho importuje JSON, který si tým sám vymyslel („digitální export Nox“). Otázka poroty „co Nox skutečně exportuje?“ pak nemá odpověď. Zvednout na P1: nahrát skutečné PDF od organizátorů, extrakce s uložením výsledku podle hashe souboru (demo nesmí stát na síti), kontrola lékařem. Otázku na formáty exportu (`00` §4) položit jako první.

**2.11 Výkon dashboardu.** FHIR je jediný zdroj, takže `GET /patients` pro 62 pacientů znamená desítky dotazů na IRIS na Raspberry Pi přes tunel a proxy s limitem 25 s. Potřeba spočítané souhrny nebo krátká cache.

**2.12 Limit nahrávání přes Vercel je 4,5 MB.** PDF `02_Diagnostika` má 3,1 MB. Delší sken ve vyšším rozlišení neprojde.

**2.13 Outbox se nikdy neodešle.** Při výpadku FHIR tablet oznámí „uloženo“ a data zůstanou navždy v SQLite. Žádný kód je nedoposílá (`store.py`, `kiosk.py:54`). D-09 slibuje opak.

**2.14 Autodeploy neumí selhat bezpečně.** Když build spadne, HEAD se už posunul a příští běh nic neudělá: rozbitý commit se nikdy nenasadí znovu ani nevrátí (`autodeploy.sh:9-16`). Chybí kontrola zdraví po nasazení a návrat k předchozímu image. Pět agentů přitom pushuje na `main` s nasazením do minuty.

**2.15 Vercel „Ignored Build Step“ přeskočí změny.** `git diff HEAD^ HEAD` vidí jen poslední commit. Push tří commitů, kde web mění jen první, se nenasadí. Použít `$VERCEL_GIT_PREVIOUS_SHA` (`09_GIT_WORKFLOW.md:50`).

**2.16 Data IRIS nejsou na disku.** Žijí v kontejneru, `docker compose down` nebo rebuild je smaže včetně všeho, co vzniklo při demu. Do checklistu: nikdy `down`, před pitchem žádný rebuild.

## 3. Věcné chyby a rozpory v dokumentech

| # | Rozpor | Kde |
|---|---|---|
| 3.1 | **Nesoulad TST nepochází z polygrafie.** PG (NOX T3) spánková stadia neměří. Čísla 313,4 vs. 353 min jsou z PSG titrace. Demo příběh i pitch tvrdí „import PG → varování TST“. | `03` §4, `12` §1, `tests/e2e/README.md`, příklad `ImportPreview` v `04` |
| 3.2 | **TST má ve zprávě tři různé hodnoty:** součet stadií 313,4 min; uvedených 353 min (= TRT 478,9 − WASO 118 − latence 7,5); z efektivity 81,4 % vychází 389,8 min. Může jít o definici, ne o chybu. **Ověřit u MVDr. Pavlacké v sobotu, než to zazní na pódiu.** Formulovat „rozdíl k ověření“, ne „chyba ve vašich datech“. | `data/extrahovano/S001…json:213-245` |
| 3.3 | Skutečné varování pro import PG existuje: sloupce „Na zádech“ a „Na boku“ jsou ve zdroji prázdné. To je poctivý bod pro demo PG. | tamtéž, řádek 134 |
| 3.4 | Demo příběh míchá tři pacienty do jednoho: S001 má přístroj 15 dní a v generátoru vzorné užívání, ale příběh jí dává „po měsíci 3 noci bez přístroje“ a čtyřletou kontrolu s reportem prismaCLOUD, který patří S002. Pitch už správně říká „S0xx“. | `03` §4 vs. `12` §1 vs. generátor |
| 3.5 | Milníky `M0–M3` a moduly `M1–M8` mají stejné značky. „M2“ je „Import diagnostiky“ i „Feature complete“. Labely issues to přebírají. | `03`, `08`, `scripts/issues.py` |
| 3.6 | `04` §4 tvrdí „veřejné je jen health“, ale kiosk a pacientská aplikace musí fungovat bez přihlášení. | `04` §4 |
| 3.7 | `13` říká, že `data/extrahovano/` je „bez identifikátorů“. Obsahuje blok fiktivní identity (jméno, RČ, adresa). `AGENTS.md` §3 zároveň říká „jméno a RČ nikdy“, i když MPI a generátor je potřebují. Upřesnit na „skutečné“. | `13`, `AGENTS.md` |
| 3.8 | „1 200 h ročně“ je celková administrativa, ne úspora. Při 20 → 2 min je úspora 1 080 h a ty 2 min nikdo nezměřil. | `12` §1, §3 |
| 3.9 | „Pilot ve FN Brno v Q1 2027“ je slib za zadavatele. Říkat „nabízíme pilot“. | `12` §1 |
| 3.10 | Adherence se opírá o americkou definici (CMS). Před českou porotou ověřit úhradové podmínky VZP. | `05` §4.3 |
| 3.11 | RČ lidí narozených před 1954 má 9 číslic bez kontrolní číslice. Pacientům je průměrně 60 let, velká část je starší než 72. Validace „mod 11“ je odmítne. Chybí i cizinci bez RČ. | `05` §6 |
| 3.12 | Kontrola RČ v CI vyžaduje lomítko (`5453014170` bez lomítka projde) a přeskakuje PDF. Únik z bodu 1.1 by tedy nezachytila. | `scripts/check_pii.py:11-12` |

## 4. Rozsah a harmonogram

- 8 modulů, zhruba 45 požadavků, přes 30 endpointů a 10 stránek. Milník „všechny P0 + P1 do soboty 18:00“ dává na většinu P1 devět hodin. Riziko „přepálený rozsah“ plán zná, ale nemá **pořadí škrtání**.
- Návrh pořadí škrtání (odshora): Excel import (nechat jen REDCap CSV), offline fronta na tabletu, YAML konfigurace konektorů, AirView (nechat prismaCLOUD), PWA (stačí responzivní stránka), most do MDTcore, benchmark VoZP.
- Před pitchem zastavit autodeploy (`systemctl stop somnoflow-autodeploy.timer`) a zamknout nasazení na Vercelu. Jinak může push kolegy restartovat backend uprostřed dema. Změna env na Vercelu se projeví až po novém nasazení.
- Záloha za Pi chybí: stejný compose s profilem `hapi` spustit na notebooku a mít nacvičené přepnutí.
- Hned v M0 ověřit na IRIS i HAPI, že `PUT Type/id` založí nový záznam. Stojí na tom celá konvence ID (D-08).

## 5. Drobnější nálezy v kódu

- `sleep.py:65` `parse_hm("53m")` a `"30 min"` spadne na `ValueError` (ověřeno spuštěním).
- `kiosk.py:54` `except (FhirError, Exception)` schová chyby v kódu jako „uloženo do outboxu“.
- `kiosk.py:35` `neck_cm` se přijme a zahodí.
- `nis_b_fhir.py:42` text sekce jde do XHTML bez escapování.
- `dotaznik/page.tsx:18` chybí ošetření výpadku sítě a pojistka proti dvojímu odeslání.
- `pi/deploy/.env.example` nemá `NIS_B_FHIR_URL`, má nepoužitý `ANTHROPIC_API_KEY`.
- `/api/docs` je veřejně dostupné přes Funnel (jen schéma).
- Hook a `ruch-hub.service` stahují cizí kód z neuzamčené větve `HEAD`.
- ESS: web má odpovědi jako čísla, `Questionnaire-ess-cz.json` jako řetězce `"0"`–`"3"` s jinými popisky.
- E2E testy neexistují (jen README), CI nehlídá nasazení.

## 6. Co je rozpracované v pracovním stromu (necommitnuto)

Změněno v `pi/backend/`, po úpravách **nespuštěné testy** (před úpravami 15/15 zelených):

| Soubor | Změna |
|---|---|
| `app/auth.py`, `app/config.py` | prázdný `API_TOKEN` → 503 místo vypnuté autentizace (1.4) |
| `app/fhir/resources.py` | ID s milisekundami proti přepsání ve stejné sekundě (2.5) |
| `app/routers/kiosk.py` | zúžený `except`, import `httpx` |
| `app/store.py`, `app/routers/health.py` | doposílání outboxu při `health` (2.13) |
| `app/domain/sleep.py` | `parse_hm` pro vstup jen v minutách |
| `tests/test_api.py`, `tests/test_domain.py` | 3 nové testy k výše uvedenému |

Ověření: `cd pi/backend && pytest -q && ruff check .`. Navíc se při kontrole nainstalovaly `web/node_modules` (je v `.gitignore`).

Nezačato: proxy a přihlášení (1.3), autodeploy (2.14), generátor (2.8), `check_pii.py` (3.12), `nis_b_fhir.py`, `dotaznik/page.tsx` a všechny úpravy dokumentů 00–15.

## 7. Návrhy vylepšení

1. **Příjem pacienta z NIS** (2.1 + 2.2): sestra zadá RČ, systém stáhne demografii z aktivního NIS. Odstraní přepis hlavičky a zdvojnásobí sílu dema přenositelnosti.
2. **Nahrání skutečného PDF od zadavatele** místo vlastního JSON (2.10).
3. **Druhá kontrola konzistence:** efektivita spánku vs. TST/TRT (3.2). Pár řádků v `domain/sleep.py`.
4. **Automatický záložní režim:** když proxy nedosáhne na Pi, vrátí ukázková data s viditelným pruhem „DEMO DATA“. Dnes je offline režim jen samostatný build.
5. **Režim poroty** (2.5): každé odeslání vlastní anonymní záznam, na plátně jen počet a průměr.
6. **Definice „terapeutického dne“:** poledne až poledne místního času, datum večera. Jinak se noci kolem půlnoci a v UTC přiřadí špatně.
7. **Otázky navíc pro MVDr. Pavlackou:** je textové pole v AMIS neproporcionální a kolik znaků na řádek? Odkud se dnes bere demografie pacienta? Která laboratorní data chtějí do výzkumu? Jaký práh pro `non_use`?
8. **Role při podpisu:** `signed_by` je volný text. Aspoň výběr sestra/lékař, ať má audit smysl.
