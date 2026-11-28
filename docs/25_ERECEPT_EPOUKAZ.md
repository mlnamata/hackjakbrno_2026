# 25 eRecept / ePoukaz, kontrola objednávek, export pro pojišťovnu, SMS před kontrolou

> Stav 28. 11.: připraveno k napojení, běží na simulátoru. Kód: `pi/backend/app/domain/orders.py` (pravidla),
> `app/connectors/erecept.py` (konektor), `app/routers/orders.py`, `app/routers/insurance.py`, web
> `/pacienti/[id]/objednavka`. Testy: `tests/test_orders_rules.py`, `test_orders_api.py`, `test_insurance_export.py`,
> E2E `16-epoukaz-export`.

## 1. Proč

Sestry dnes ručně vyplňují dlouhé žádosti a poukazy na pomůcky (maska, filtry, hadice, zvlhčovač, přístroj). Všechny údaje přitom systém má: diagnózu, přístroj a jeho nastavení, adherenci, datum výdeje a z něj nároky. SomnoFlow žádost předvyplní, zkontroluje a odešle; sestra jen vybere položky a potvrdí výstrahy.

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
- identita pacienta a pojišťovna: SomnoFlow zná jen pseudonym, konektor je doplní z NIS (MPI) až při odeslání a nikam je neukládá.

Dokud `sukl` není nastavený, odeslání vrátí 503 `erecept_not_configured` a nic neodejde.

## 5. Export pro pojišťovnu (žádost o přístroj)

Detail pacienta → **Export pro pojišťovnu (PDF)**: jedno PDF s titulní stranou a pěti dokumenty: zpráva z polygrafie, zpráva z titrace PSG, kontrola PAP, příloha k žádosti o PAP, noční protokol (PSG). U zpráv se použije poslední **podepsaná**; když není, vloží se koncept z dat označený „KONCEPT – NEPODEPSÁNO“. Chybějící podklad = strana „údaj chybí“ s důvodem. Titulní strana ukazuje stav všech dokumentů a upozornění z kontroly úplnosti (např. chybějící ORL). API: `GET /patients/{id}/insurance-export` (PDF), `?format=json` (přehled pro UI).

## 6. SMS připomenutí blížící se kontroly

`VISIT_REMINDER_DAYS` (výchozí `3,1`): SMS 3 dny a 1 den před kontrolou, každá jednou za termín, jen s telefonem a souhlasem pacienta (stejně jako ostatní SMS, docs/19). Text bez klinických údajů: „připomínáme kontrolu ve spánkové ambulanci za 3 dny, 30. 11. 2026. Pokud nemůžete přijít, ozvěte se prosím na tel. …“ (telefon z `AMBULANCE_PHONE`). Běží v rámci `POST /notifications/dispatch` (automaticky podle `NOTIFY_AUTORUN`), stav v Nastavení.
