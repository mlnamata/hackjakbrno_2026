# 26 Kalendář objednávání pacientů (#70)

Nahrazuje stávající kalendář ambulance, ve kterém nešlo vyhledat pacienta. Stránka **Kalendář** (`/kalendar`), dostupná lékaři, sestře i porotě (demo).

## Použití
- **Týden nebo den.** Pracovní dny po až pá, 7:00 až 16:00, po půlhodinách. Šipky, tlačítko Dnes, filtr ambulance. Na telefonu se otevře denní pohled.
- **Objednání:** klik na volný čas, nebo **Nová objednávka**. Dialog nabízí jen skutečně volné časy (po čtvrthodinách) vybraného zdroje, takže obsazený čas nejde vybrat.
- **Najít pacienta:** tlačítko otevře stejné vyhledání jako Alt+P (jméno, RČ, datum narození, pseudonym; výsledky jen pseudonym a maska). U pacienta **Termíny** ukáže jeho budoucí termíny, **Objednat** založí nový.
- **Přesun a zrušení:** klik na termín → *Přesunout nebo změnit* / *Zrušit termín* (s potvrzením).
- **Z detailu pacienta:** tlačítko *Objednat termín* otevře kalendář s předvyplněným pacientem (`/kalendar?novy=S001`; `?pacient=S001` ukáže jeho termíny).
- **Spánková laboratoř (hospitalizace):** diagnostika (PSG) a titrace jsou pod mřížkou po dnech, pokoje 1 až 5. Pacient nastupuje vždy ve 13:00 a je na pokoji do rána (délka 18 h, do 7:00), upřesnila MVDr. Pavlacká 28. 11. Starší termíny s lůžkem „Postel N“ se čtou jako „Pokoj N“.
- **Zavřené dny:** v záhlaví dne „Zavřít den“ (důvod nepovinný). Ten den nejde objednat do ambulance ani na hospitalizaci (`closed_day`), volné časy jsou prázdné. Už objednané termíny zůstávají, kalendář ukáže jejich počet a zruší se přes Hromadně zrušit (SMS pacientům). API `GET/POST /calendar/closed-days`, `DELETE /calendar/closed-days/{den}`, SQLite.
- **Plán kontrol na PAP:** po 3 měsících užívání, po roce a po 2 letech od zahájení (dál ročně). Na roční kontrole se předepisuje hadice, filtr a maska, po 2 letech navíc zvlhčovač (`domain/sleep.py` `pap_visit_plan`). Karta pacienta ukazuje plán se stavem, při objednání kontroly PAP kalendář napíše, co se na ní předepisuje.

## Pravidla (návrh, ověřit se zadavatelkou, docs/21 §K)
Druhy a výchozí délky: kontrola PAP 30 min, první vyšetření 45, nasazení polygrafu 30, výdej komponent 20, jiné 30. Kolize: dva termíny na stejné ambulanci nebo lůžku se nesmí překrývat; tentýž pacient nemůže mít dva termíny ve stejnou dobu. Minulost, víkend a čas mimo ordinační dobu server odmítne s vysvětlením. Čtvrthodinový krok.

## API (`/api/v1`)
`GET /appointments/meta`, `GET /appointments?from=&to=&patient_id=`, `GET /appointments/slots?day=&kind=&resource=&minutes=`, `POST /appointments`, `PUT /appointments/{id}`, `DELETE /appointments/{id}` (= zrušení, záznam zůstane se stavem `cancelled`). Chyby: 409 `conflict` (se seznamem kolizí), 422 s kódem pravidla (`weekend`, `outside_hours`, `in_the_past`, …).

## Data a FHIR
Termíny jsou ve stavové SQLite (`appointments`) a **každá změna se zapisuje do FHIR `Appointment`** (`{pid}-appt-{yyyymmdd}[-NN]`, `status` booked/cancelled, `serviceType` z kódu druhu, `minutesDuration`; při výpadku FHIR do outboxu). Díky tomu kalendář sám krmí `next_visit` (zrušené se nepočítají), varování `visit_due` a předkontrolní dotazník 2 dny před kontrolou (docs/22). Termíny ze seedu nebo z NIS (FHIR `Appointment`) kalendář zobrazuje také; jejich přesun či zrušení vytvoří lokální záznam se stejným ID, který je nahradí.

## SMS pacientovi (zapojení do docs/19)
Využívá stejnou službu jako upozornění na nepoužívání PAP: poskytovatel `sim` (schránka simulátoru) nebo `webhook`, v režimu `webhook` jen s telefonem a souhlasem pacienta (`patient_contacts`), doručenka do `notification_log` proti duplicitám.
- **Při objednání** odejde potvrzení („máte objednaný termín … 15. 12. 2026 v 09:00“), **při přesunu** informace o změně, **při zrušení** oznámení o zrušení. Každá SMS se pro daný termín a čas pošle nejvýš jednou. Změna jen poznámky SMS nevyvolá.
- V dialogu je zaškrtávátko *Poslat pacientovi SMS* (výchozí zapnuto) a stav telefonu pacienta. Po uložení stránka napíše, zda SMS odešla, nebo že pacient nemá telefon se souhlasem.
- **Připomínky** 3 a 1 den před termínem už posílá `dispatch` (`VISIT_REMINDER_DAYS`, docs/19), protože kalendář zapisuje termín do FHIR `Appointment` a z něj se čte `next_visit`. Zrušený termín se do připomínek nepočítá.
- Text SMS nenese klinické údaje (jen kdy a kde, kontakt na ambulanci z `AMBULANCE_PHONE`). Vypnout lze celé odesílání přes `SMS_PROVIDER` a u konkrétního termínu zaškrtávátkem.
- API: `POST /appointments` a `PUT /appointments/{id}` berou `notify` (výchozí `true`), `DELETE /appointments/{id}?notify=false`; odpověď nese `sms.status` (`delivered`, `no_contact`, `not_requested`, `already_sent`, `not_needed`).

## Co zbývá
Odpovědi zadavatelky na pravidla (docs/21 §K) a podle nich konstanty v `app/domain/calendar.py`. Skutečné spojení s AMIS (MLLP / integrační engine) nastaví nemocnice, kalendář už mluví přes konektor. Test: `pi/backend/tests/test_calendar.py`, E2E `tests/e2e/specs/23-kalendar.spec.ts`.

## Hromadné rušení a termíny v aplikaci pacienta (#72)
- **Hromadně zrušit** (kalendář, jen lékař a správce; sestře proxy vrátí 403): rozsah dní, volitelně jedna ambulance, interní důvod. Nejdřív náhled, kolik termínů a pacientů to zasáhne. `POST /appointments/bulk-cancel` `{date_from, date_to?, resource?, reason, notify}`. Termíny zůstanou se stavem `cancelled` a důvodem v poznámce, uloží se jednou FHIR transakcí (při výpadku outbox).
- Každý pacient dostane **jednu SMS za všechny** své zrušené termíny, text „z provozních důvodů“, interní důvod nikdy. Opakované volání SMS nezdvojí.
- **Připomínka kontroly** (docs/19) nově obsahuje hodinu termínu z kalendáře.
- **Aplikace pacienta**: karta „Moje termíny“, `GET /patient-app/{token}/appointments` (budoucí termíny včetně zrušených, bez poznámek personálu).

## Synchronizace s NIS (AMIS) přes konektor (#72)
Kalendář nezná konkrétní NIS. Posílá a přijímá neutrální termín (`NisAppointment` v `app/connectors/base.py`,
pacient podle RČ) přes aktivní konektor, takže výměna AMIS za jiný NIS znamená jen jiný konektor (AGENTS.md §3).

| Směr | NIS-A (AMIS, HL7 v2.5.1) | NIS-B (FHIR R4) |
|---|---|---|
| ClinicFlow → NIS | `SIU^S12` nový, `S13` přesun, `S14` změna, `S15` zrušení (SCH, PID s RČ, AIL místo) | `Appointment`, podmíněný PUT podle `identifier` ClinicFlow |
| NIS → ClinicFlow | `POST /api/v1/nis/appointments?nis=nis-a`, tělo zpráva SIU (S12–S15, S17, SCH-25 `Cancelled`) | totéž s `?nis=nis-b`, tělo `Appointment` |

- **Odchozí:** objednání, přesun, zrušení i hromadné rušení pošlou zprávu do aktivního NIS. Odpověď API nese `nis`
  (`delivered` / `failed`). Výpadek NIS objednání nezastaví. V demu zprávy končí ve schránkách na stránce Integrace.
- **Příchozí:** termín se páruje podle ID ClinicFlow (SCH-1 / `identifier`), jinak podle ID v NIS (`{pid}-nis-{id}`).
  Nový, přesun i zrušení se promítnou do kalendáře a FHIR. Zpět do NIS se **neposílají** (žádná smyčka).
  NIS je u svých termínů zdroj pravdy: kolize nebo čas mimo pravidla se uloží a vrátí ve `warnings`, aby je lékař
  vyřešil. Nic se potichu neopravuje. Neznámé RČ vrátí 404 `patient_unknown` (nejdřív načíst pacienta z NIS).
- **Ukázka:** karta „Termín z NIS do kalendáře“ na stránce Integrace vloží ukázkovou zprávu
  (`GET /sim/nis/appointment-example`) a přijme ji. Sestra příjem z NIS volat nesmí (proxy 403).

## Úkoly ambulance (TODO list v kalendáři)
Karta „Úkoly ambulance“ nad kalendářem: společný seznam pro lékaře a sestry, volitelně s termínem (prošlé červeně,
dnešní modře), odškrtnutí, smazání, posledních 20 hotových. API `GET/POST /todos`, `PATCH/DELETE /todos/{id}`.
Stav aplikace (pracovní úkoly), ne pacientská data, proto SQLite (tabulka `staff_todos`).
Test: `pi/backend/tests/test_calendar_nis.py`.

## 6. Demo data: kalendář jako v ostrém provozu
Aby demo nevypadalo prázdně, **kalendář se při startu backendu sám naplní** (`app/seed/demo_calendar.py`, vypnutí `CALENDAR_DEMO_SEED=0`), ale jen když v něm nejsou žádné lokální termíny. Vychází z „dneška“ aplikace a zaplní tento a příští týden:

- **Ambulance 1** každý pracovní den, **Ambulance 2** v úterý a ve čtvrtek; zhruba 7 pacientů na ordinaci a den (příští týden méně), poledne bez termínů.
- Mix druhů termínů jako v praxi: kontroly PAP (hlavní část), první vyšetření, nasazení polygrafu, výdej komponent, konzultace, s poznámkami („přinést zprávu praktického lékaře“, „výměna filtrů a hadice“).
- **Noční laboratoř**: 2 až 4 lůžka z 5 v pracovní noci, o víkendu méně; polysomnografie a titrace.
- Pacienti se střídají (nikdo nemá dva termíny v rozmezí 7 dní), bez kolizí na zdrojích; stejný seed dává pokaždé stejný kalendář.
- Na přehledu je karta **Dnes v ambulanci** s dnešními termíny.
- Nové naplnění na požádání: `POST /api/v1/sim/calendar/seed` (smaže lokální termíny a vytvoří je znovu). Termíny jsou jen ve stavové SQLite, do FHIR se nezapisují (start nezatěžuje FHIR server); termíny z FHIR seedu (příští kontroly) zůstávají vedle nich.


## Další vyšetření pacienta při objednání (28. 11.)

V dialogu **Nová objednávka / Změnit termín** se po výběru pacienta a času ukáže panel **Další vyšetření pacienta**: termíny ve spánkovém centru a vyšetření na jiných odděleních nemocnice (−30 až +90 dní) a upozornění pro lékaře. Objednávku **neblokuje** (tvrdé kolize řeší dál `conflicts`, 409).

| Upozornění (`domain/calendar.context_hints`) | Kdy |
|---|---|
| `same_day` | pacient má ten den jiné vyšetření (i noc v laboratoři končící ráno) |
| `after_lab_night` | noc předtím je ve spánkové laboratoři (PSG, titrace) |
| `duplicate` | stejný druh termínu už má objednaný v příštích 60 dnech |
| `hospital_near` | plánovaná hospitalizace / operace ±7 dní |
| `near` (info) | jiné vyšetření ±3 dny |
| `patient_sick` (info) | pacient v aplikaci hlásí nemoc (deník) |

Vyšetření z jiných oddělení dodá **aktivní konektor NIS** (`NisConnector.fetch_schedule`): NIS-A dotazem HL7 `SQM^S25` → `SRR^S26` (segmenty SCH), NIS-B FHIR `Appointment?patient.identifier=…`. Zatím simulované (`connectors/nis_directory.schedule_for`, stabilní podle RČ), v UI červená tečka. API `GET /appointments/context?patient_id&start&kind&ignore_id`. Prahy (60 dní, ±7, ±3) jsou NÁVRH, ověřit se zadavatelkou. Testy `tests/test_calendar_context.py`, E2E `24-kalendar-souvislosti`.

## 7. Potvrzení účasti SMS (odpověď „OK“)

> Kód: `pi/backend/app/routers/visit_confirm.py`, tabulka `visit_confirmations`, kalendář (`confirmation` u termínu). Testy: `tests/test_visit_confirm.py`.

- **Kdy:** `VISIT_CONFIRM_DAYS` dní před termínem (výchozí **4**; termín objednaný později dostane SMS hned, nejpozději den předem). Každý termín jednou, běží v rámci `POST /notifications/dispatch` (ručně `POST /visit-confirmations/dispatch`). Jen s telefonem a souhlasem pacienta (docs/19).
- **Text:** „ClinicFlow: máte termín ve spánkové ambulanci 2. 12. 2026 v 9:30. Potvrďte prosím účast odpovědí OK na tuto SMS. Pokud nemůžete přijít, ozvěte se prosím na tel. …“ Bez klinických údajů.
- **Odpověď:** příchozí SMS posílá brána na `POST /sms/inbound` `{"from": "+420…", "text": "…"}` (s API tokenem). Pacient se pozná podle telefonu uloženého se souhlasem, odpověď patří k nejbližšímu termínu, který čeká na potvrzení.
  - **Platí jen „OK“** (velikost písmen, mezery a tečka/vykřičník na konci nevadí): stav `confirmed`, pacient dostane „děkujeme, účast je potvrzená“.
  - Cokoli jiného („přijdu“, „ano“, „NE“): stav `unclear`, pacient dostane „odpovězte prosím jen OK, nebo zavolejte“ a personál zprávu „Nejasná odpověď na potvrzení termínu“. Pozdější „OK“ termín ještě potvrdí.
  - Neznámé číslo: nic se neprozradí (`unknown_sender`).
- **Kalendář:** u termínu „✓ OK“, „čeká na OK“ nebo „? odpověď“, v detailu termínu řádek Potvrzení. Při přesunu termínu se žádost pošle znovu (nový čas).
- Bez SMS brány (demo): odpověď pacienta jde zadat přes `POST /sim/sms-sim/reply {"patient_id","text"}`.
