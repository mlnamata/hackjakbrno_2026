# 28 · Pacientský portál: specifikace pro implementaci (AI agenti)

> Zadání majitele projektu (28. 11.): pacient si v aplikaci zapisuje poznámky, ptá se lékaře nebo sestry, dostává
> e-mailová upozornění, při nemoci si označí „jsem nemocný“, aby nepřišel o nárok kvůli neplnění plánu (do 2 týdnů se to
> nepočítá), vidí svá data. K tomu další funkce níže. Dokument je psaný tak, aby podle něj šlo stavět bez doptávání:
> u každé funkce je datový model, API, UI, pravidla, testy a kritéria „hotovo“.
>
> **Před začátkem přečti:** AGENTS.md (pravidla obsahu, oblasti), docs/04 §5.2 (API pacientské aplikace),
> docs/05 §4 (prahy), docs/19 (upozornění, souhlas), docs/24 (design). Kontrakt měň nejdřív v docs/04.

## 0. Co už funguje (stav 28. 11.)

| Funkce | Kde | Stav |
|---|---|---|
| Vstup do aplikace: QR kód od sestry, přihlášení přes Identitu občana (simulace), zapamatování v telefonu | `/pacient`, `/pacient/nia`, `patient_portal.nia_login` | ✅ |
| Přehled terapie: poslední noc, adherence 7/30 dní, další kontrola | `/pacient/[token]`, `GET /patient-app/{token}/summary` | ✅ |
| Moje hodnoty: noci 30 dní, AHI, únik, tlak, ESS, BMI | `/pacient/[token]/hodnoty`, `GET …/values` | ✅ |
| Žádost o pomůcky a stav žádosti | `/pacient/[token]/pomucky`, `…/components`, `…/component-requests` | ✅ nabídka podle posledních předpisů (poukazy, objednávky, katalog: výrobek, velikost, datum), s nárokem předvybráno, „stejné jako minule“ / „jiná velikost nebo typ“ (`change`); žádost nese `details`. Personál: seznam s hloubkou výpisu (aktivní / 30 / 90 dní / vše: `GET /component-requests?status=all&days=`) a přepínačem Podrobně |
| Deník (nemoc, maska, špatný spánek, cesta) | `/pacient/[token]/denik`, `…/diary` | ✅ jen zápis; **nemoc zatím nemění výpočty**, jen se připíše k varování |
| Upozornění v aplikaci (nepoužívání, kontrola, dotazník) | `GET …/notifications` | ✅ |
| Dotazník před kontrolou a ESS z aplikace | `/pacient/[token]/pred-kontrolou`, `…/ess-session` | ✅ |
| **Zprávy lékaři / sestře** | `/pacient/[token]/zpravy`, personál `/zpravy-pacientu` | ✅ F2 (bez AI návrhu odpovědi) |
| **Poznámky („notes“)** | `/pacient/[token]/poznamky`, `…/notes`, složka „Poznámky pacienta“ | ✅ (#78) |
| **E-mailová upozornění** | `/pacient/[token]/nastaveni`, `/pacient/email/overit`, `/pacient/email/odhlasit` | ✅ F3 (`EMAIL_PROVIDER=log` dokud není SMTP; týdenní souhrn F5 zatím neodesílá nic) |
| **Omluvené noci při nemoci** (nepočítají se do adherence) | `/pacient/[token]` „Jsem nemocný/á“, `…/sick`, docs/05 §4.3b | ✅ (#75); epizody = deník `nemoc` + tabulka `sick_extensions` |

## 1. Společná pravidla (platí pro všechny funkce)

1. **Identita:** pacient je identifikovaný tokenem aplikace (`app_tokens`), nikdy jménem. V UI personálu jen pseudonym (`S011 · žena · 58 let`). Do e-mailu ani do push zprávy **nikdy** zdravotní údaj, jméno ani diagnóza, jen „máte novou zprávu“ + odkaz.
2. **Klinická logika** (adherence, omluvené noci, nároky) je deterministický kód v `pi/backend/app/domain/` s testy. Žádná AI.
3. **AI** smí jen navrhnout odpověď personálu (F2) a ta je odlišená a odchází až po odeslání člověkem. Pacientovi AI nikdy neodpovídá sama.
4. **Souhlas:** e-mail i SMS jen se souhlasem (časové razítko, kdo, kanál), odvolatelný jedním klikem. Bez souhlasu se nic neposílá.
5. **Audit:** každý zápis pacienta i personálu má `created_at`, autora (pacient / role personálu) a nesmaže se natvrdo, jen `deleted_at` (kvůli dohledatelnosti).
6. **Úložiště:** stav aplikace v SQLite (`pi/backend/app/store.py`), klinicky významné věci zároveň do FHIR (sloupec „FHIR“ u každé funkce). Data zůstávají na Pi (on-prem).
7. **UI pacienta:** Ø věk 60 let: písmo ≥ 17 px, dotykové plochy ≥ 48 px, jedna hlavní akce na obrazovce, čeština pro laiky, funguje offline (poslední data z `localStorage`, zápisy do fronty jako `lib/offline-queue.ts`). Simulované části mají jen červenou tečku (`components/sim-dot.tsx`), slovo „simulace“ se na webu nepíše.
8. **Oprávnění:** veřejné cesty pacienta přidat do `PUBLIC_API` v `web/src/proxy.ts` (vzor: `…/(summary|…|diary)`), personál podle `web/src/lib/auth.ts` (sestra smí F1–F4 číst a odpovídat, porota jen synteticky).
9. **Hotovo** = backend testy (`pytest -q`, `ruff check .`), web (`npm run lint`, `npm run build`), E2E scénář v `tests/e2e/specs`, kontrakt v docs/04, krátký zápis do tohoto dokumentu (stav ✅).

## 2. Funkce

Priorita: **P1** = požadavek majitele, stavět hned · **P2** = navržené vylepšení.

### F1 · Poznámky pacienta (notes) · P1

**Proč:** pacient si chce zapsat cokoli (jak se vyspal, otázky na kontrolu, vedlejší účinky), ne jen pevné kategorie deníku.

- **UI pacient:** `/pacient/[token]/poznamky`. Seznam poznámek (nejnovější nahoře), tlačítko „Nová poznámka“ (text do 2 000 znaků, datum výchozí dnes). Přepínač **„Ukázat lékaři“** (výchozí vypnuto = soukromá). Štítek „Na kontrolu“ (poznámka se objeví v kontrolním listu před návštěvou, #65). Úprava a smazání vlastní poznámky.
- **UI personál:** ve složce pacienta karta „Poznámky pacienta“, jen sdílené (`shared=1`). Soukromé poznámky personál **nevidí**.
- **Data:** tabulka `patient_notes(id, patient_id, created_at, updated_at, note_date, text, shared INTEGER, for_visit INTEGER, deleted_at)`.
- **API:**
  - `GET /patient-app/{token}/notes` → `[{id, note_date, text, shared, for_visit, created_at, updated_at}]`
  - `POST /patient-app/{token}/notes` `{text, note_date?, shared?, for_visit?}` → poznámka; 422 prázdný text nebo > 2 000 znaků
  - `PUT /patient-app/{token}/notes/{id}`, `DELETE /patient-app/{token}/notes/{id}` (měkké smazání)
  - `GET /patients/{pid}/notes` (personál, jen `shared=1 AND deleted_at IS NULL`)
- **FHIR:** sdílená poznámka jako `Observation` kategorie `survey`? **Ne.** Poznámka není klinický nález → jen SQLite. (Pokud ji lékař převezme do zprávy, jde do zprávy jako text.)
- **Testy:** soukromá poznámka se personálu nevrátí; smazaná se nevrátí nikomu; délka a prázdný text 422.
- **Hotovo:** pacient zapíše poznámku, sdílenou vidí lékař ve složce, soukromou ne.

### F2 · Zprávy lékaři a sestře (zabezpečená komunikace) · P1

**Proč:** pacient se chce zeptat (maska tlačí, může přístroj na dovolenou, nedostal pomůcky), bez telefonování.

- **UI pacient:** `/pacient/[token]/zpravy`. Vlákna (konverzace). „Nová zpráva“: výběr **tématu** (Maska a pomůcky · Přístroj a tlak · Termín · Vyšetření a výsledky · Jiné), text do 2 000 znaků, volitelně **1 fotka** (např. otlak od masky; PNG/JPEG/WEBP do 2 MB, kontrola podle obsahu jako `routers/products.upload_image`). Nad formulářem trvalé upozornění: „Zprávy čteme v pracovní dny, odpovídáme do 2 pracovních dnů. Při zhoršení zdraví volejte 155.“ Stav zprávy: odesláno → přečteno → odpovězeno.
- **UI personál:** nová položka menu **„Zprávy od pacientů“** (`/zpravy-pacientu`) s počtem nepřečtených (jako odznak u Přehledu). Seznam vláken: pacient (pseudonym), téma, stáří; filtr „čeká na odpověď“, „moje“. Detail vlákna s historií, odpověď, **„Převzít“** (přiřadí si vlákno), **„Uzavřít“**. Odkaz na složku pacienta. Volitelně **„Návrh odpovědi (AI)“**: návrh vložený do pole, vizuálně AI (fialová, `AiBadge`), odešle se až po kliknutí člověka; v datech `ai_suggested=1`.
- **Data:** `message_threads(id, patient_id, topic, status: open|answered|closed, assigned_to, created_at, updated_at)`, `messages(id, thread_id, author: patient|staff, author_label, text, image, created_at, read_at, ai_suggested INTEGER)`.
- **API (pacient):** `GET /patient-app/{token}/threads`, `POST /patient-app/{token}/threads` `{topic, text}` (+ multipart foto `POST …/threads/{id}/image`), `GET /patient-app/{token}/threads/{id}` (označí odpovědi personálu jako přečtené), `POST /patient-app/{token}/threads/{id}/messages` `{text}`.
- **API (personál):** `GET /threads?status=open|answered|closed&mine=`, `GET /threads/{id}`, `POST /threads/{id}/messages` `{text, ai_suggested?}`, `POST /threads/{id}/assign`, `POST /threads/{id}/close`, `GET /threads/unread-count`.
- **Pravidla:** pacient max. 10 nových vláken za 24 h (ochrana); prázdný text 422; zpráva personálu → upozornění pacientovi (F3, v aplikaci vždy, e-mailem jen se souhlasem). Odpověď nikdy neobsahuje automatický klinický závěr.
- **FHIR:** `Communication` (subject pacient, sender/recipient, payload text) při odeslání; obrázek jako `Media`/`Binary`. Selhání FHIR → outbox (`store.add_outbox`).
- **Testy:** pacient nevidí cizí vlákno (jiný token → 404); sestra odpoví, pacient vidí odpověď a upozornění; rate limit; foto se špatným obsahem 415.
- **Hotovo:** pacient pošle dotaz s fotkou, sestra odpoví z „Zprávy od pacientů“, pacient dostane upozornění.

### F3 · E-mailová upozornění · P1

**Proč:** pacient nemusí aplikaci otevírat, dozví se o odpovědi, připravených pomůckách, kontrole.

- **Souhlas a ověření (double opt-in):** v aplikaci `/pacient/[token]/nastaveni` pole e-mail + zaškrtnutí souhlasu → backend pošle ověřovací e-mail s odkazem `/pacient/email/overit?k=<token>` (platnost 48 h). Do ověření se nic jiného neposílá. Každý e-mail má odkaz **„Odhlásit upozornění“** (`/pacient/email/odhlasit?k=…`, bez přihlášení).
- **Kdy se posílá** (každé zvlášť vypínatelné v nastavení pacienta):

  | Událost | Výchozí | Text e-mailu (bez zdravotních údajů) |
  |---|---|---|
  | odpověď v Zprávách (F2) | zapnuto | „Ve ClinicFlow máte odpověď ze spánkové ambulance.“ |
  | pomůcky připravené / nelze vyřídit (#69) | zapnuto | „Stav vaší žádosti se změnil.“ |
  | připomínka kontroly (2 dny předem, docs/19 §11) | zapnuto | „Blíží se kontrola ve spánkové ambulanci, otevřete aplikaci.“ |
  | dotazník před kontrolou | zapnuto | „Vyplňte prosím krátký dotazník před kontrolou.“ |
  | nepoužívání přístroje 3 noci (docs/19) | zapnuto | „Máte v aplikaci nové upozornění.“ |
  | týdenní souhrn (F5) | vypnuto | „Váš týdenní přehled je připravený.“ |

- **Odesílání:** služba `pi/backend/app/services/email.py` se stejným rozhraním jako `services/sms.py`: `EMAIL_PROVIDER=log|smtp|webhook` (`log` = jen záznam, výchozí, v UI personálu červená tečka), `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` (jen `pi/deploy/.env`), `EMAIL_FROM`. Odesílá se z fronty (tabulka `email_outbox`), max. 1 e-mail stejného druhu za 12 h na pacienta, opakování při chybě 3× s odstupem.
- **Data:** `patient_email(patient_id PK, email, verified_at, consent_at, unsubscribed_at, prefs JSON)`, `email_tokens(token PK, patient_id, kind: verify|unsubscribe, expires_at, used_at)`, `email_outbox(id, patient_id, kind, created_at, sent_at, attempts, error)`.
- **API:** `GET/PUT /patient-app/{token}/email` `{email, consent, prefs}`; `GET /email/verify?k=` a `GET /email/unsubscribe?k=` (veřejné); personál `GET /patients/{pid}/email` jen `{has_email, verified, masked: "j***@seznam.cz"}`.
- **FHIR:** souhlas jako `Consent` (scope patient-privacy, kanál e-mail), odvolání = `Consent.status=inactive`.
- **Testy:** bez ověření se nic neposílá; po odhlášení se nic neposílá; text e-mailu neobsahuje pseudonym ani hodnoty (test hledá číslice a slova AHI/ESS); limit 12 h.
- **Hotovo:** pacient zadá e-mail, ověří ho, po odpovědi sestry dostane e-mail (u `log` záznam v logu a červená tečka).

### F4 · „Jsem nemocný“: omluvené noci nepoškodí plnění plánu · P1

**Proč:** pacient s horečkou nebo rýmou přístroj nepoužívá a bojí se, že kvůli „neplnění plánu“ přijde o nárok na pomůcky a úhradu. Krátká nemoc se nemá počítat.

- **Pravidlo (deterministické, `domain/sleep.py`):**
  1. Pacient označí **epizodu nemoci** (od–do, nejvýš 7 dní zpětně; „do“ může zůstat otevřené).
  2. Noci v epizodě jsou **omluvené**: do výpočtu adherence se **nezapočítávají** (vypadnou z čitatele i jmenovatele okna), nespouští varování `non_use` ani SMS/e-mail o nepoužívání.
  3. Omluvit jde nejvýš **14 nocí v jedné epizodě**. Noci od 15. dne epizody se počítají normálně a personál dostane úkol **„Dlouhodobá nemoc, posoudit“** (zpráva pro lékaře jako v docs/19), lékař může omluvu prodloužit (záznam kdo a proč).
  4. Strop **30 omluvených nocí za 365 dní** (ochrana před zneužitím), nad něj jen se souhlasem lékaře.
  5. Když pacient přístroj v omluvenou noc **použil ≥ 4 h**, noc se počítá normálně (omluva nesmí uškodit).
  6. Omluva se týká **jen interního plnění plánu** (adherence, varování, návrh signálního kódu VZP 99978/99979). Na nárok na komponenty (`component_entitlements`, podle data výdeje) nemá vliv. Pravidla pojišťovny ClinicFlow nemění; ve zprávě a v podkladu k signálnímu kódu se omluvené noci uvedou („z toho 5 nocí omluveno pro nemoc, 12.–16. 11.“), aby je lékař mohl doložit.
- **Výpočet:** nová funkce `adherence(usage_hours, excused: list[bool] | None = None)`; omluvené noci (podle bodů 2–5) se z okna vyřadí. Když okno po vyřazení obsahuje < 7 nocí, kategorie je `insufficient` („málo dat“), ne `poor`. Všechna volání (`PatientView.pap_summary`, alerts, reporty, `vzp`) berou `excused` z tabulky epizod.
- **UI pacient:** v aplikaci výrazné tlačítko **„Jsem nemocný/á“** (hlavní obrazovka, a v upozornění na nepoužívání). Formulář: od kdy, do kdy (nevím), co vás trápí (rýma · horečka · kašel · operace/nemocnice · jiné), poznámka. Po uložení: „Rozumíme. Noci od 12. do 16. 11. se do plnění plánu nepočítají (nejvýš 14 dní). Až budete zdraví, dejte vědět tlačítkem Už jsem zdravý/á.“ Tlačítko **„Už jsem zdravý/á“** epizodu uzavře.
- **UI personál:** ve složce pacienta u adherence štítek „5 nocí omluveno (nemoc)“, v grafu nocí omluvené noci šrafované; ve varováních text; úkol „Dlouhodobá nemoc“ s akcí **„Prodloužit omluvu“ / „Neprodlužovat“**.
- **Data:** `sick_episodes(id, patient_id, date_from, date_to, reason, note, created_at, closed_at, extended_until, extended_by, extension_note)`. Stávající deník (`patient_diary` kind `nemoc`) se při prvním spuštění převede na epizody.
- **API:** `GET/POST /patient-app/{token}/sick` `{date_from, date_to?, reason, note?}` → epizoda + `excused_nights` + `excused_until`; `POST /patient-app/{token}/sick/{id}/close`; personál `GET /patients/{pid}/sick`, `POST /patients/{pid}/sick/{id}/extend` `{until, note}` (jen lékař).
- **FHIR:** epizoda jako `Condition` s `verificationStatus=unconfirmed` a `category=problem-list-item`? **Ne** (pacient si nemoc nediagnostikuje). Ukládá se jako `Observation` kód `sick-episode` (vlastní `CodeSystem` v `shared/`) s `effectivePeriod`, `meta.tag=patient-reported`.
- **Testy (povinné, prahy v docs/05 §4 se zdrojem „rozhodnutí majitele 28. 11.“):**
  - 30 nocí, 5 nemoc + 0 h, zbytek 6 h → adherence 100 % (25/25), ne 83 %;
  - epizoda 20 dní → omluveno 14, 6 nocí se počítá, vznikne úkol „Dlouhodobá nemoc“;
  - noc v nemoci s 5 h se počítá jako splněná;
  - strop 30 nocí / 365 dní;
  - zpětně nejvýš 7 dní (422);
  - během omluvené epizody nevznikne `non_use` ani SMS.
- **Otázka pro zadavatelku** (doplnit do docs/21): jsou 14 dní, strop 30 nocí a 7 dní zpětně správné hranice? Uznává pojišťovna doložené omluvené noci?
- **Hotovo:** pacient označí nemoc, adherence ve složce i v aplikaci se přepočítá, varování nevznikne, po 14 dnech lékař dostane úkol.

### F5 · Moje data a trendy · P2

- Týdenní souhrn (noci ≥ 4 h, průměr, nejlepší noc), graf 90 dní s přepínačem 30/90/365, vysvětlivky „proč je to důležité“ u AHI a úniku, porovnání s minulým měsícem šipkou.
- **Stažení mých dat** (GDPR čl. 15 a 20): PDF přehled a FHIR `Bundle` (JSON) pacienta přes `GET /patient-app/{token}/export?format=pdf|fhir`. Jen vlastní data, bez interních poznámek personálu.
- Testy: export obsahuje jen data tohoto pacienta; PDF se vygeneruje i bez nocí („údaj chybí“).

### F6 · Připomínky výměny pomůcek · P2

- Když vznikne nárok (`component_entitlements.entitled_now` přejde na true), upozornění: „Od 30. 1. máte nárok na novou masku. Požádat?“ s tlačítkem, které rovnou vytvoří žádost (`component-requests`). Připomínka čištění (maska denně, hadice týdně, filtr podle výrobce) jako zaškrtávací seznam s opakováním.
- Testy: upozornění vznikne jednou na nárok; po žádosti zmizí.

### F7 · Moje termíny · P2

- Seznam termínů z kalendáře (docs/26), tlačítka **Potvrdit**, **Nemohu přijít** (důvod → úkol pro sestru „přeobjednat“), **Přidat do kalendáře** (`.ics`). Připomínka den předem (F3).
- API `GET /patient-app/{token}/appointments`, `POST …/appointments/{id}/confirm|cancel-request`.

### F8 · Návody a pomoc · P2

- Krátké návody s obrázky: nasazení masky, čištění, co dělat při úniku (poradce při úniku #66 se odkazuje sem), hluk, suchost. Obsah jako Markdown v `web/src/content/navody/*.md`, spravuje lékař. Vyhledávání v návodech. U zprávy F2 nabídka „Nepomůže vám tento návod?“ podle tématu.

### F9 · Cestování s přístrojem · P2

- „Jedu na cesty“: od–do, s přístrojem / bez. S přístrojem: **potvrzení pro letiště** (PDF, dvojjazyčné CZ/EN, model přístroje a že jde o zdravotnický prostředek), vydá se až po schválení lékařem (úkol). Bez přístroje: noci se počítají jako omluvené **jen se schválením lékaře** (jinak normálně), sdílí strop s F4.

### F10 · Pečovatel / rodina · P2

- Pacient může dát **náhled jen pro čtení** blízké osobě: samostatný token s omezením (hodnoty, termíny, ne zprávy a poznámky), odvolatelný, s platností. Užitečné u seniorů. Audit, kdo a kdy náhled otevřel.

### F11 · Přístupnost a pohodlí · P2

- Přepínač velkého písma (125 %), vysoký kontrast, předčítání textu (Web Speech API, čeština), tmavý režim podle systému. Funguje offline (poslední data, fronta zápisů).

### F12 · Souhlasy a soukromí · P2

- Stránka „Soukromí“: přehled souhlasů (SMS, e-mail, sdílení s pečovatelem) s datem a možností odvolat; „Kdo viděl moje data“ (z auditu přístupů personálu ke složce, bez jmen, jen role a datum). Odhlášení ze všech zařízení (zneplatní token, nový přes QR nebo Identitu občana).

### F13 · Motivace bez nátlaku · P2

- Série nocí ≥ 4 h, týdenní cíl, pochvala při zlepšení; žádné žebříčky ani srovnávání s ostatními. Nikdy výčitky („nesplnil jste“), ale nabídka pomoci (návod, zpráva sestře).

## 3. Souhrn datového modelu (nové tabulky v `store.py`)

`patient_notes`, `message_threads`, `messages`, `patient_email`, `email_tokens`, `email_outbox`, `sick_episodes`; P2: `caregiver_tokens`, `reminders`, `travel_requests`. Všechny tabulky přidat do `_SCHEMA` (CREATE IF NOT EXISTS) a migrovat sloupce jako u `kiosk_sessions.device`.

## 4. Pořadí práce a oblasti (AGENTS.md §1)

| Krok | Co | Oblast |
|---|---|---|
| 1 | F4 doménová logika `adherence(..., excused)` + testy, prahy do docs/05 §4, otázka do docs/21 | C2 (`domain/`), C1 (docs) |
| 2 | F4 API a UI (pacient + složka + úkol pro lékaře) | C2, C3 |
| 3 | F1 poznámky (backend + UI) | C2, C3 |
| 4 | F2 zprávy (backend, pacient, „Zprávy od pacientů“ pro personál), bez AI | C2, C3 |
| 5 | F3 e-mail (služba, double opt-in, fronta, napojení na F2, #69, docs/19 připomínky) | C2, C3, Pi (`.env` SMTP) |
| 6 | E2E: `24-poznamky`, `25-zpravy-pacient-sestra`, `26-email-souhlas`, `27-omluvene-noci` | C4 |
| 7 | P2 funkce F5–F13 podle zájmu, každá jako samostatné issue | C2, C3 |

## 5. Otázky, které přidat do docs/21 (zadavatelka)

1. Hranice omluvených nocí: 14 dní na epizodu, 30 nocí za rok, zpětně 7 dní? Uznává pojišťovna doložené omluvené noci při posuzování spolupráce?
2. Kdo odpovídá na zprávy pacientů (sestra, lékař, oba) a v jaké lhůtě? Smí zprávy obsahovat fotky?
3. Smí nemocnice posílat pacientům e-maily a z jaké adresy (SMTP nemocnice)?
4. Potvrzení pro letiště: vydáváte ho dnes? V jaké podobě?

## 6. Mimo rozsah

Chat v reálném čase, videohovor, platby, diagnostika nebo doporučení léčby ze strany systému, push notifikace přes App Store / Google Play (PWA push až po F3 jako samostatný krok).

## Doplněno 28. 11. (#66): pomocníci pro starší pacienty
- **Předčítání otázek** na tabletu (tlačítko „Přečíst nahlas“, hlas zařízení, čeština, pomaleji); komponenta `ReadAloud` jde použít i jinde. Funguje jen tam, kde prohlížeč řeč umí, jinak tlačítko není vidět.
- **Poradce při úniku z masky** v „Moje hodnoty“: při úniku nad cílem (`targets.leak_p95_max`) jednoduché tipy (nasazení, utažení pásků, čištění polštářku, opotřebení) a tlačítko „Požádat o konzultaci masky“, které založí žádost o pomůcky pro sestru. Tipy jsou obecné, bez léčebných rad.
- **Souhlas na tabletu** se zapisuje i jako FHIR `Consent` (docs/19).
Testy: `test_kiosk.py`, E2E `29-pacient-pomocnici`.
