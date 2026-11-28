# 25 eRecept / ePoukaz, kontrola objednávek, export pro pojišťovnu, SMS před kontrolou

> Stav 28. 11.: připraveno k napojení, běží na simulátoru. Kód: `pi/backend/app/domain/orders.py` (pravidla),
> `app/connectors/erecept.py` (konektor), `app/routers/orders.py`, `app/routers/insurance.py`, web
> `/pacienti/[id]/objednavka`. Testy: `tests/test_orders_rules.py`, `test_orders_api.py`, `test_insurance_export.py`,
> E2E `21-epoukaz-export`.

## 1. Proč

Sestry dnes ručně vyplňují dlouhé žádosti a poukazy na pomůcky (maska, filtry, hadice, zvlhčovač, přístroj). Všechny údaje přitom systém má: diagnózu, přístroj a jeho nastavení, adherenci, datum výdeje a z něj nároky. ClinicFlow žádost předvyplní, zkontroluje a odešle; sestra jen vybere položky a potvrdí výstrahy.

**eRecept vs. ePoukaz:** pomůcky k PAP jsou zdravotnické prostředky a předepisují se poukazem. Elektronický poukaz (ePoukaz) jde do stejného centrálního úložiště SÚKL jako eRecept na léky. Konektor je proto jeden (`EPrescriptionConnector`) a jde rozšířit i o léky.

## 2. Tok pro sestru

1. Detail pacienta → **Objednat pomůcky (ePoukaz)**, nebo na Přehledu u žádosti pacienta z aplikace → **Vytvořit ePoukaz** (položky ze žádosti jsou předvybrané, po odeslání se žádost označí „připraveno k vyzvednutí“).
2. Předvybrané jsou položky, na které vznikl nárok. Odůvodnění je sestavené z dat (diagnóza, přístroj, režim, nastavení, adherence, reziduální AHI), dá se upravit.
3. Kontrola běží průběžně. **Každou výstrahu musí sestra potvrdit „Beru na vědomí“**, jinak je „Odeslat ePoukaz“ zamčené. Server odeslání bez potvrzení odmítne i mimo UI (HTTP 409).
4. Po odeslání: identifikátor poukazu, zápis do FHIR (`DeviceRequest` na každou položku, v poznámce odůvodnění a potvrzené výstrahy), historie objednávek u pacienta.

## 3. Kontrola, zda objednávka dává smysl (deterministická pravidla, ne AI)

| Kód | Závažnost | Kdy |
|---|---|---|
| `missing_diagnosis` | vysoká | v záznamu chybí G47.3 |
| `no_pap_device` | vysoká | komponenty bez PAP přístroje v záznamu |
| `device_too_new` | vysoká | nový přístroj dřív než 4 roky od výdeje (docs/05 §4.6) |
| `not_entitled` | střední | komponenta před vznikem nároku (maska, filtry, hadice 1× ročně; zvlhčovač 1× za 2 roky), uvede datum |
| `ordered_recently` | střední | stejná položka objednaná v posledních 60 dnech |
| `qty_over_limit` | střední | víc kusů, než se obvykle předepisuje najednou |
| `humidifier_unused` | střední | zvlhčovač, ale noční data říkají, že ho přístroj nepoužívá |
| `low_adherence` | střední | adherence „nedostatečná“ (< 70 % nocí ≥ 4 h, docs/05 §4.4) |
| `mask_size_missing` | nízká | maska bez velikosti |
| `empty`, `unknown_item`, `duplicate_item`, `qty_invalid` | vysoká / střední | chybná objednávka (prázdná, neznámá položka, nulový počet) |

Výstraha neblokuje natrvalo: personál může mít důvod (rozbitá maska před nárokem). Proto „Beru na vědomí“, ne zákaz. Prahy 60 dní a „obvyklý počet“ jsou **návrh, ověřit u MVDr. Pavlacké** (docs/21).

## 4. Co chybí ke skutečnému napojení na SÚKL

`ERECEPT_PROVIDER=sim` (výchozí) ukládá poukazy do schránky simulátoru (`deliveries`, `erecept-sim`). Pro `sukl`:

- certifikát pro komunikaci se SÚKL a registrace pracoviště a předepisujících (`ERECEPT_CERT_PATH`, `ERECEPT_WORKPLACE_ID`, `ERECEPT_SUKL_URL`),
- implementace klienta podle aktuální technické dokumentace SÚKL pro ePoukaz (záměrně neimplementováno bez ověřeného rozhraní: radši odmítnout, než poslat neplatný poukaz),
- mapování položek na kódy číselníku zdravotnických prostředků (`kod_szp`, teď `null`),
- identita pacienta a pojišťovna: ClinicFlow zná jen pseudonym, konektor je doplní z NIS (MPI) až při odeslání a nikam je neukládá.

Dokud `sukl` není nastavený, odeslání vrátí 503 `erecept_not_configured` a nic neodejde.

## 5. Export pro pojišťovnu (žádost o přístroj)

Detail pacienta → **Export pro pojišťovnu (PDF)**: jedno PDF s titulní stranou a pěti dokumenty: zpráva z polygrafie, zpráva z titrace PSG, kontrola PAP, příloha k žádosti o PAP, noční protokol (PSG). U zpráv se použije poslední **podepsaná**; když není, vloží se koncept z dat označený „KONCEPT – NEPODEPSÁNO“. Chybějící podklad = strana „údaj chybí“ s důvodem. Titulní strana ukazuje stav všech dokumentů a upozornění z kontroly úplnosti (např. chybějící ORL). API: `GET /patients/{id}/insurance-export` (PDF), `?format=json` (přehled pro UI).

## 6. SMS připomenutí blížící se kontroly

`VISIT_REMINDER_DAYS` (výchozí `3,1`): SMS 3 dny a 1 den před kontrolou, každá jednou za termín, jen s telefonem a souhlasem pacienta (stejně jako ostatní SMS, docs/19). Text bez klinických údajů: „připomínáme kontrolu ve spánkové ambulanci za 3 dny, 30. 11. 2026. Pokud nemůžete přijít, ozvěte se prosím na tel. …“ (telefon z `AMBULANCE_PHONE`). Běží v rámci `POST /notifications/dispatch` (automaticky podle `NOTIFY_AUTORUN`), stav v Nastavení.

## 7. ePoukaz podle modulu AMIS*HD (podklady od zadavatele, 28. 11.)

Podklady: manuál ICZ „NIS AMIS*HD MODUL ePoukaz / ePoukaz Přehled“ a novější verze editoru. ClinicFlow se řídí jeho modelem, aby sestra z AMIS poznala všechna pole, stavy a akce. Kód: `app/domain/epoukaz.py` (pravidla, stavový automat), `app/routers/epoukaz.py`, web `/pacienti/[id]/epoukaz` (browser + editor) a `/epoukaz` (Přehled). Testy `tests/test_epoukaz.py`, E2E `26-epoukaz-amis`.

**Co z manuálu platí a jak je to u nás**

| AMIS*HD | ClinicFlow |
|---|---|
| Na poukaz jde předepsat **jen jeden zdravotnický prostředek** | Objednávka s více položkami se rozpadne na **jeden ePoukaz na položku** (SMS pacientovi jen jedna za objednávku) |
| 3 typy: léčebná/ortopedická, foniatrická, brýle | všechny tři v číselníku, pro PAP se používá léčebná |
| 6 panelů editoru: Hlavička, Typ pomůcky, Podléhá schválení (nově „Údaje pro zdravotní pojišťovnu“), Pacient, Vystavil, Souborové přílohy (+ nově Blokace výdejny) | stejné panely a pole (číslo poukazu, datum vystavení, platnost, poznámka, dočasnost, nezaměňovat, kód ZP, množství, MJ, úhrada PACIENT/UHR1/UHR2/UHR3, specifikace, zdůvodnění, stanovisko revizního lékaře, číslo žádanky PZS, číslo schválení, datum signálního kódu, evidenční číslo ZP, notifikace, druh pojištění, diagnóza, odbornost, pracoviště, vzdání se práva výběru výdejny) |
| Povinná pole: diagnóza; u schvalování specifikace a zdůvodnění | „Formulář obsahuje tyto chyby“, bez nich nejde Uložit |
| Platnost 30 dnů, výjimečně až 1 rok | výchozí 30 dnů, server odmítne víc než 365 |
| Uložit → **Rozpracovaný**; Vystavit → číslo poukazu | Uložit / Uložit a vystavit; číslo přidělí konektor (v simulaci `SIM…`) |
| **Dva stavy**: Stav ePoukazu a Stav schválení | oba, přechody přesně podle tabulek manuálu (`doctor_action`, `external_event`) |
| Akce lékaře: Storno, Vyžádat podklady, Podklady dodány, Schváleno ZP, Zamítnuto ZP | tlačítka podle toho, co stav dovolí (`available_actions`) |
| Výdejna a pojišťovna nastavují své stavy z centrálního úložiště | v simulaci je vyvolá demo tlačítka („Pojišťovna schválila“, „Výdejna vydala vše“…) |
| **Načíst změny** (SeznamPoukazuZmena), sloupec Změna, „Pouze změny“, proklik načte poukaz | stejné: události čekají, dokud je lékař nenačte; proklik z Přehledu příznak zruší |
| Notifikace SMS/EMAIL při vystavení a při schválení | SMS ano (stejná brána jako docs/19), e-mail zatím ne |
| Přílohy se nahrávají přímo do CÚeP | panel je, nahrávání se doplní až s napojením na CÚeP |

Stavy poukazu: Rozpracovaný, Čeká na podklady z výdejny, Předepsaný, Připravovaný, Částečně vydaný, Plně vydaný, Nedokončený výdej, Připravované podklady, Výdejna dodala podklady, Zrušený. Stavy schválení: Nevyžaduje schválení, Ke schválení, Převzato ZP, Dožádání informací ZP, Schválený, Zamítnutý.

**Zachováno z dřívější verze:** kontrola smysluplnosti a povinné „Beru na vědomí“ u každé výstrahy (server vystavení bez potvrzení odmítne, HTTP 409).

**Návrh k ověření (docs/21):** které položky podléhají schválení (přístroj ano, komponenty ne), výchozí úhrada UHR1, odbornost a pracoviště předepisujícího. Maximální úhradu, cenu a doplatek doplní číselník ZP ze SÚKL, ClinicFlow je nevymýšlí.

## 8. Objednávání podle historie

Nová objednávka vychází z toho, co se pacientovi už objednalo (`app/services/order_history.py`):

- **Poslední objednávka každé položky** (datum, počet, velikost, číslo poukazu, stav) je vidět u položky v objednávce i v historii pod ní.
- **Velikost masky** se převezme z poslední objednávky masky.
- **Nárok se počítá od posledního objednání**, ne od výdeje přístroje (`component_entitlements` dostává `last_issued`). Právě objednaná maska tedy nemá nárok hned, další vznikne za interval (maska, filtry, hadice 12 měsíců, zvlhčovač 24). Předvybrané jsou jen položky, na které nárok teď je.
- Kontrola „stejná položka byla objednána v posledních 60 dnech“ čte poukazy.
- Do historie se nepočítají rozpracované, zrušené, zamítnuté a nedokončené poukazy (pomůcka pacientovi nebyla dána).
- API: `GET /patients/{id}/order-history`, `GET /patients/{id}/order-draft` (nese `history` a `last` u položek).

## 9. Co je hotové a co zatím jen slibujeme

Pravidlo pro prezentaci, pitch i text v aplikaci: **hotové říkáme jako hotové, ostatní jen jako „připravujeme“**. Nic z pravého sloupce netvrdíme jako funkční.

| Hotové a ověřené (běží na simulátoru stejného rozhraní) | Zatím jen slibujeme (připravujeme) |
|---|---|
| Datový model, pole, povinná pole a stavový automat ePoukazu podle manuálu AMIS*HD | Skutečné odeslání do centrálního úložiště SÚKL/CÚeP (potřebuje certifikát pracoviště a registraci předepisujícího) |
| Editor, browser, Přehled, Načíst změny, akce lékaře | Načítání skutečných změn od výdejen a pojišťoven (služba SeznamPoukazuZmena) |
| Objednávání podle historie, kontrola výstrah („Beru na vědomí“) | Číselník zdravotnických prostředků ze SÚKL (kódy, úhrady, ceny, limity) |
| SMS pacientovi při vystavení, schválení a zamítnutí (stejná brána jako docs/19) | E-mailové notifikace; reálná SMS brána v nemocnici |
| Kalendář objednávání, SMS o termínu | Obousměrná synchronizace kalendáře s AMIS (#72) |
| Panel Souborové přílohy (místo pro ně) | Nahrávání příloh do CÚeP |

V aplikaci se u těchto částí píše „připravujeme“ (např. e-mail v ePoukazu). Do pitche a na slidy patří jen levý sloupec.
