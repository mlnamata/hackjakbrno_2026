# 19 · Upozornění na nepoužívání přístroje: SMS pacientovi a zpráva lékaři

Pacient, který přestane používat PAP přístroj, to sám nehlásí. Systém to pozná z nočních dat a postupně upozorní nejdřív pacienta, potom lékaře. Tohle je celý popis: co se kdy stane, jak se to nastavuje, jak to vyzkoušet a co je potřeba ověřit před ostrým provozem.

## 1. Co se kdy stane

| Počet nocí v sérii | Co systém udělá | Komu |
|---|---|---|
| **3** | pošle **SMS** s výzvou, ať se pacient ozve ambulanci, pokud má potíže s maskou nebo tlakem | pacientovi |
| **5** | vytvoří **zprávu v Přehledu lékaře** (červený odznak u menu, karta „Zprávy pro lékaře“), volitelně i SMS lékaři | lékaři |

- **Noc bez užití** = užití přístroje **méně než 4 hodiny** nebo **žádná data** (práh z [05](05_FHIR_MODEL.md) §4.3).
- **Série** se počítá od včerejší noci zpět, nejdále do dne výdeje přístroje. Stačí jedna noc s užitím ≥ 4 h a série končí.
- **Epizoda** je den první noci série. Každý krok (SMS, zpráva lékaři) odejde **jen jednou za epizodu**, takže pacient nedostává SMS každý den. Když začne přístroj používat a později zase přestane, vznikne nová epizoda a upozornění se pošle znovu.
- Prahy 3 a 5 jsou nastavitelné (`NOTIFY_PATIENT_DAYS`, `NOTIFY_DOCTOR_DAYS`). Existující varování `non_use` ve worklistu ([05](05_FHIR_MODEL.md) §4.4, v prvních 30 dnech už po 2 nocích) zůstává beze změny, tohle je navíc.
- Zpráva lékaři obsahuje, jestli SMS pacientovi odešla. Když pacient nemá souhlas a telefon, napíše to („SMS pacientovi se NEPODAŘILO odeslat, chybí telefon se souhlasem“), takže lékař ví, že musí zavolat sám. Text zprávy se po vytvoření nemění, i když se kontakt doplní později.

## 2. Kdy se to spouští

- **Automaticky** na pozadí backendu každých `NOTIFY_INTERVAL_MIN` minut (výchozí 60) a hned po startu. Vypnutí: `NOTIFY_AUTORUN=0`.
- **Ručně**: `POST /api/v1/notifications/dispatch`, nebo v aplikaci *Nastavení → Upozornění → Spustit kontrolu teď* (lékař).
- Kontrola je **idempotentní**: její opakování nic nepošle podruhé (záznam v tabulce `notification_log`, klíč pacient + krok + epizoda).
- Když SMS brána selže, krok se **nezaznamená jako odeslaný** a zkusí se při další kontrole. Lékaři se zpráva vytvoří i tak, s poznámkou o selhání.
- Když pacient nemá telefon se souhlasem, SMS čeká (nic se neposílá) a zkusí se znovu, až kontakt přibude.

## 3. Souhlas a telefon pacienta (GDPR)

- SMS se v ostrém režimu (`webhook`) pošle **jen pacientovi s uloženým telefonem a souhlasem**. Telefon se bez souhlasu **vůbec neukládá** (`PUT .../contact` s `consent: false` vrací 422).
- Souhlas a telefon zadává personál v **detailu pacienta** (karta „SMS upozornění pacientovi“), lékař i sestra. Telefon musí být v mezinárodním tvaru (`+420 777 123 456`).
- Odvolání souhlasu telefon **smaže** (`DELETE .../contact`), tlačítko je na stejné kartě.
- Rozhraní telefon nikdy nezobrazuje celý, jen maskovaný (`+420 *** *** 456`). Do SMS ani do logů se nedává jméno pacienta, jen text bez identifikace.
- V režimu `sim` (demo) souhlas nevyžadujeme, protože se nic neodesílá a pacienti jsou syntetičtí.
- ⚠️ Právní stránku (znění souhlasu, doba uchování telefonu, zda smí SMS obsahovat zdravotní informaci) musí před ostrým provozem potvrdit pověřenec nemocnice. Text SMS je záměrně obecný a neuvádí diagnózu.

## 4. Kde to uvidí lékař a sestra

| Role | Co vidí |
|---|---|
| **Lékař** | karta **Zprávy pro lékaře** v Přehledu s tlačítkem „Přečteno“, červený odznak s počtem nepřečtených u položky Přehled, v Nastavení stav SMS brány a tlačítko ruční kontroly, v detailu pacienta kartu s kontaktem |
| **Sestra** | karta s kontaktem v detailu pacienta (zadá telefon a souhlas), **ne** zprávy pro lékaře a **ne** nastavení |

SMS pacientovi se zapisuje i do FHIR jako `Communication` (médium SMS, odkaz na varování), takže je vidět v časové ose a v pacientské aplikaci ([05](05_FHIR_MODEL.md) §3).

## 5. SMS brána (`SMS_PROVIDER`)

| Hodnota | Co dělá |
|---|---|
| `sim` (výchozí) | Nic neodchází. SMS se zapíše do logu (`GET /api/v1/sim/sms-sim/inbox`). Pro vývoj, demo a pitch. |
| `webhook` | Pošle `POST` na `SMS_WEBHOOK_URL` s hlavičkou `Authorization: Bearer <SMS_WEBHOOK_TOKEN>` (když je token nastaven) a JSON tělem. Jakákoli odpověď 2xx = přijato. |

Tělo požadavku na bránu:

```json
{ "to": "+420601000111", "from": "ClinicFlow", "text": "ClinicFlow: přístroj jste 3 noci po sobě nepoužil(a) …", "reference": "S011-2026-11-08" }
```

`reference` je ID pacienta a epizody (nebo `…-doctor`), hodí se na dohledání doručenky u operátora. Konkrétní poskytovatel (SMS brána nemocnice, GoSMS, Twilio apod.) se připojí buď přímo, pokud umí tento tvar, nebo malým adaptérem, který ho převede. Mezi odesláním a doručením brána nic dalšího nevrací, doručenku řeší poskytovatel.

Do `deliveries` se zapisuje každý pokus (`sms-webhook`, stav `delivered` / `failed`), do logu SMS jen maskovaný telefon.

## 6. Nastavení (`pi/deploy/.env`)

| Proměnná | Výchozí | Význam |
|---|---|---|
| `NOTIFY_PATIENT_DAYS` | 3 | od kolika nocí bez užití jde SMS pacientovi |
| `NOTIFY_DOCTOR_DAYS` | 5 | od kolika nocí jde zpráva lékaři |
| `NOTIFY_AUTORUN` | 1 | kontrola na pozadí (0 = jen ručně) |
| `NOTIFY_INTERVAL_MIN` | 60 | jak často (minimum 1 minuta) |
| `SMS_PROVIDER` | sim | `sim` nebo `webhook` |
| `SMS_WEBHOOK_URL`, `SMS_WEBHOOK_TOKEN` | – | adresa a token SMS brány |
| `SMS_SENDER` | ClinicFlow | odesílatel |
| `AMBULANCE_PHONE` | – | uvede se v textu SMS (co zavolat) |
| `DOCTOR_NOTIFY_PHONE` | – | volitelně SMS lékaři (E.164) |

Po změně `.env` restartovat backend (`docker compose up -d`). Tajné hodnoty (`SMS_WEBHOOK_TOKEN`) nikdy do gitu.

## 7. API

| Metoda | Cesta | Poznámka |
|---|---|---|
| POST | `/notifications/dispatch` | ruční kontrola → `{sent, notifications[], doctor_messages[], failed[], skipped[], stored}` |
| GET | `/notifications/config` | nastavení bez tajných údajů |
| GET / PUT / DELETE | `/patients/{id}/contact` | kontakt a souhlas; PUT `{phone, consent: true, consent_by?}` |
| GET | `/staff/messages?unread=true` | zprávy pro lékaře |
| POST | `/staff/messages/{id}/read` | označit jako přečtené |
| GET | `/sim/sms-sim/inbox` | schránka simulátoru SMS |

Sestra smí jen kontakt pacienta, zprávy lékaře, konfiguraci a ruční kontrolu smí jen lékař (`web/src/lib/auth.ts`).

## 8. Jak si to vyzkoušet

Lokálně bez nemocnice, proti falešné SMS bráně:

```bash
python3 scripts/generate_synthetic.py
cd pi/backend
# falešná brána, která jen vypisuje příchozí SMS
python3 - <<'PY' &
import http.server, json
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        print(json.loads(self.rfile.read(int(self.headers["content-length"]))), flush=True)
        self.send_response(200); self.end_headers()
http.server.HTTPServer(("127.0.0.1", 9099), H).serve_forever()
PY
DATA_SOURCE=bundles BUNDLES_DIR=../../data/synthetic/bundles DB_PATH=/tmp/somno.db API_TOKEN=devtoken \
  CLOCK_TODAY=2026-11-27 SMS_PROVIDER=webhook SMS_WEBHOOK_URL=http://127.0.0.1:9099/send \
  uvicorn app.main:app --port 8000
```

Pak v aplikaci otevřít detail pacienta **S011**, zadat telefon a souhlas, v *Nastavení* dát „Spustit kontrolu teď“ a brána vypíše SMS. V Přehledu lékaře jsou zprávy pro S011 až S015, S019 a S069 (5 a více nocí). Pacienti S048 a S066 mají přesně 3 noci, tedy jen SMS, lékař o nich zprávu zatím nemá.

Automatické testy: `cd pi/backend && pytest tests/test_notifications.py` (série nocí, české skloňování, jednou za epizodu, souhlas a maskování telefonu, selhání brány, schránka lékaře).

## 9. Co je potřeba ověřit před ostrým provozem

- [ ] Poskytovatel SMS a jeho tvar API (viz §5), případně adaptér. Zatím ověřeno jen proti falešné bráně.
- [ ] Právní stránka souhlasu se SMS (§3), znění souhlasu, uchování telefonu.
- [ ] Text SMS (je v `app/routers/notifications.py`, `PATIENT_TEXT`), zda ho ambulance chce jinak.
- [ ] Hranice 3 a 5 nocí s MVDr. Pavlackou ([00](00_ZADANI.md) §4). Jsou nastavitelné, tedy jde je změnit bez zásahu do kódu.
- [ ] Doručování zprávy lékaři mimo aplikaci (SMS nebo e-mail). SMS je hotová přes `DOCTOR_NOTIFY_PHONE`, e-mail zatím není.
- [ ] Časové pásmo „včerejška“. Noci se berou podle data v datech z cloudu výrobce, ne podle hodin na Pi.

## 10. Kde je kód

| Co | Soubor |
|---|---|
| série nocí, kroky eskalace, skloňování | `pi/backend/app/domain/escalation.py` (+ testy) |
| odeslání SMS (sim, webhook) | `pi/backend/app/services/sms.py` |
| kontrola, API, souhlas, zprávy lékaři | `pi/backend/app/routers/notifications.py` |
| tabulky (kontakty, log, zprávy lékaři) | `pi/backend/app/store.py` |
| kontrola na pozadí | `pi/backend/app/main.py` (`lifespan`) |
| karta zpráv, odznak, kontakt, nastavení | `web/src/components/doctor-messages.tsx`, `contact-card.tsx`, `web/src/app/(staff)/nastaveni/page.tsx` |

## Připomenutí blížící se kontroly (28. 11.)

Kromě upozornění na nepoužívání posílá dispatch i **SMS připomenutí kontroly** `VISIT_REMINDER_DAYS` dní předem (výchozí 3 a 1), každou jednou za termín, se stejným pravidlem telefonu a souhlasu. Text bez klinických údajů, s telefonem ambulance (`AMBULANCE_PHONE`). Podrobně [25_ERECEPT_EPOUKAZ.md](25_ERECEPT_EPOUKAZ.md) §6.

## Souhlas pacienta na tabletu jako FHIR Consent (#66)
Když pacient na tabletu zadá telefon a zaškrtne souhlas, uloží se (1) telefon se souhlasem do `patient_contacts` (jako dřív) a (2) souhlas jako FHIR `Consent` (`{pid}-consent-sms-{čas}`: `status=active`, `scope=patient-privacy`, `provision.type=permit`, účel „na žádost pacienta“, rozšíření `consent-channel=sms`, `consent-given-on=tablet pacienta`). **Telefonní číslo se do FHIR neukládá.** Při výpadku FHIR jde zdroj do outboxu. Odvolání souhlasu (smazání kontaktu) zatím do FHIR nepíše `Consent` se stavem `inactive` (doplníme).
