# 26 Kalendář objednávání pacientů (#70)

Nahrazuje stávající kalendář ambulance, ve kterém nešlo vyhledat pacienta. Stránka **Kalendář** (`/kalendar`), dostupná lékaři, sestře i porotě (demo).

## Použití
- **Týden nebo den.** Pracovní dny po až pá, 7:00 až 16:00, po půlhodinách. Šipky, tlačítko Dnes, filtr ambulance. Na telefonu se otevře denní pohled.
- **Objednání:** klik na volný čas, nebo **Nová objednávka**. Dialog nabízí jen skutečně volné časy (po čtvrthodinách) vybraného zdroje, takže obsazený čas nejde vybrat.
- **Najít pacienta:** tlačítko otevře stejné vyhledání jako Alt+P (jméno, RČ, datum narození, pseudonym; výsledky jen pseudonym a maska). U pacienta **Termíny** ukáže jeho budoucí termíny, **Objednat** založí nový.
- **Přesun a zrušení:** klik na termín → *Přesunout nebo změnit* / *Zrušit termín* (s potvrzením).
- **Z detailu pacienta:** tlačítko *Objednat termín* otevře kalendář s předvyplněným pacientem (`/kalendar?novy=S001`; `?pacient=S001` ukáže jeho termíny).
- **Spánková laboratoř:** noční vyšetření (PSG, titrace) jsou pod mřížkou po dnech, lůžka 1 až 5 jako na papírovém protokolu technika (docs/23). Nástup 19:00 až 23:00, výchozí délka 10 h.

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
Napojení na kalendář v AMIS (obousměrně) přes konektor NIS, hromadné rušení. Test: `pi/backend/tests/test_calendar.py`, E2E `tests/e2e/specs/23-kalendar.spec.ts`.

## 6. Demo data: kalendář jako v ostrém provozu
Aby demo nevypadalo prázdně, **kalendář se při startu backendu sám naplní** (`app/seed/demo_calendar.py`, vypnutí `CALENDAR_DEMO_SEED=0`), ale jen když v něm nejsou žádné lokální termíny. Vychází z „dneška“ aplikace a zaplní tento a příští týden:

- **Ambulance 1** každý pracovní den, **Ambulance 2** v úterý a ve čtvrtek; zhruba 7 pacientů na ordinaci a den (příští týden méně), poledne bez termínů.
- Mix druhů termínů jako v praxi: kontroly PAP (hlavní část), první vyšetření, nasazení polygrafu, výdej komponent, konzultace, s poznámkami („přinést zprávu praktického lékaře“, „výměna filtrů a hadice“).
- **Noční laboratoř**: 2 až 4 lůžka z 5 v pracovní noci, o víkendu méně; polysomnografie a titrace.
- Pacienti se střídají (nikdo nemá dva termíny v rozmezí 7 dní), bez kolizí na zdrojích; stejný seed dává pokaždé stejný kalendář.
- Na přehledu je karta **Dnes v ambulanci** s dnešními termíny.
- Nové naplnění na požádání: `POST /api/v1/sim/calendar/seed` (smaže lokální termíny a vytvoří je znovu). Termíny jsou jen ve stavové SQLite, do FHIR se nezapisují (start nezatěžuje FHIR server); termíny z FHIR seedu (příští kontroly) zůstávají vedle nich.
