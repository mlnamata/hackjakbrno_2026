# 06 · Konektory a importy

Vše, co přichází zvenku nebo odchází ven, jde přes konektor. Jádro ClinicFlow zná jen FHIR a neutrální objekty (`ClinicalReport`, `ImportPreview`).

## 1. NIS (výstup zpráv a výsledků)

| Konektor | Simuluje | Formát | Soubor |
|---|---|---|---|
| **NIS-A** | současný AMIS | HL7 v2.5.1 `ORU^R01` (MSH, PID, OBR, OBX NM pro hodnoty, OBX TX pro text zprávy) + text v neproporcionálním písmu pro vložení | `pi/backend/app/connectors/nis_a_hl7v2.py` ✅ |
| **NIS-B** | budoucí NIS | FHIR R4 `transaction`: Composition + DocumentReference (text, PDF) + Observation | `pi/backend/app/connectors/nis_b_fhir.py` ✅ |
| MDTcore | jiný FHIR systém (Rakhaton2026) | FHIR R4 souhrn spánku | `connectors/mdtcore.py` (P2, [07](07_KOMPATIBILITA_MDTCORE.md)) |

**Příjem pacienta podle RČ (obousměrně, #50):** konektor má kromě `send_report` i `fetch_patient(rc) → PatientDemographics`. NIS-A pošle HL7 v2 `QRY^A19` a čeká `ADR^A19` s PID a IN1 (v demu odpovídá simulátor AMIS, v produkci MLLP nebo integrační engine), NIS-B volá FHIR `Patient?identifier=https://ncez.mzcr.cz/fhir/sid/rcis|<RČ>` (`NIS_B_FHIR_URL`, bez něj simulátor). `POST /api/v1/patients {rc}` vezme **aktivní** NIS, výsledek porovná s MPI ([05](05_FHIR_MODEL.md) §6): pacient existuje → vrátí ho (rozdíly jména a data narození v `conflicts`), jinak založí `Patient` s novým pseudonymem S### (RČ a jméno jen jako FHIR identifikátor a name, v lokální DB jen otisk RČ proti duplicitám). Do UI jde maska (iniciály, rok narození, pojišťovna), ukázka výměny má jméno i RČ zakryté. Simulovaný adresář (fiktivní osoby s neplatnou kontrolní číslicí RČ): `pi/backend/app/connectors/nis_directory.py`, v aplikaci Dotazník (QR, tablet) → „Pacient podle rodného čísla“. Zkušební RČ: `545301/4170` (S001), `660501/2280` (S002), `751120/1000` (nový).

**Přidání nového NIS:** nová třída s `id`, `name`, `description`, `send_report(report) -> Delivery` + registrace v `connectors/registry.py`. V produkci HL7 v2 přes MLLP nebo integrační engine (InterSystems HealthShare/Ensemble, Mirth), FHIR přes REST s OAuth2.

**Demo:** stránka `/integrace`: přepínač aktivního NIS a dvě schránky vedle sebe (`GET /sim/{nis}/inbox`).

## 2. Diagnostika: Nox (PG NOX T3, PSG)

- **Vstup v demu:** „digitální export“ odvozený 1:1 z reportu S001: `data/vzory/nox_S001_pg.json` (s RČ → párování `rc`), `data/vzory/nox_S001_psg.json` (titrace, bez RČ → párování `name_dob`, nesoulad TST 313,4 vs. 353 min) a `data/vzory/nox_S001_pg_report.txt` (textová vrstva PDF reportu pro parser PDF). Generuje `scripts/make_vzory_devices.py`.
- **V produkci:** Noxturnal exportuje reporty jako **PDF** (výchozí), HTML nebo RTF, signály jako EDF/EDF+ a tabulky přes Export v datových pohledech ([18_ZJISTENO.md](18_ZJISTENO.md) §1). Hlavní cesta je **PDF report → parser**, tabulkový export jako doplněk.
- **Výstup:** `DiagnosticReport` + `Observation` na každý řádek tabulek: respirační události (celkem / na zádech / na boku / počet), SpO₂ a TF, architektura spánku (min, % TST), arousal, PLMS.
- **Validace (Data Quality Guard, `app/domain/data_quality.py`, #53):** součet stadií vs. TST (S001: 313,4 vs. 353 min), efektivita spánku vs. TST/TRT (S001: uvedeno 81,4 %, z TST/TRT 73,7 %), artefakt tepové frekvence mimo 30–180/min (S001 PSG: max 200, min 29,1), chybějící indexy polohy, rozsahy hodnot. Náhled má `quality: {score, issues, level}`, po potvrzení vznikne `DetectedIssue/{reportId}-dq` navázaný na vyšetření. Nic se neopravuje. Kontrola počet × index × doba záměrně chybí (jmenovatel indexu je hodnoticí doba, falešné poplachy).
- **PDF → FHIR:** text-based PDF → `pdfplumber` tabulky; sken → OCR `tesseract` (`ces`) nebo AI extrakce (P2), vždy s kontrolou lékařem.

## 3. Domácí PAP: prismaCLOUD (Löwenstein) a AirView (ResMed)

**Přenos dat ze stroje na cloud:** přístroj (prisma, AirSense) má modem nebo SD kartu → data noc co noc do cloudu výrobce → lékař vidí v portálu. Dnes se report tiskne a přepisuje. ClinicFlow: konektor stáhne export (v produkci API/partner integrace výrobce, v demu import souboru nebo tlačítko „Synchronizovat cloud“ nad simulátorem).

| Zdroj | Vstup v demu | Data |
|---|---|---|
| prismaCLOUD | report „PŘEHLED“ (S002, `data/extrahovano/S002_kontrola_PAP.json`) + CSV nocí (syntetické) | nastavení (CPAP 7 hPa, softPAP), užití, AHI, oAI/cAI/oHI/cHI, únik medián/P95, tlak medián/P90, zvlhčení |
| AirView | compliance export (soubor pro Excel) v demu jako CSV `data/vzory/airview_S011_compliance.csv` (simulovaný formát, oddělovač `,`, desetinná tečka: `patient_last_name, patient_first_name, date_of_birth, device, date, usage_hours, ahi, leak_95_l_min, pressure_median_cmh2o`; nepoužitá noc = `usage_hours` 0 a prázdné hodnoty; 30 nocí S011, po importu naskočí `non_use` + `low_adherence`); v produkci AirView Extract (XML) nebo AirView Exchange (API přes integrační tým ResMed) | totéž; podrobná data drží AirView jen 30 dní (AirSense 11: 90) → import aspoň týdně |
| prismaTS | **CSV export terapeutických dat** + PDF reporty (z PC softwaru k prisma přístrojům). Demo: `data/vzory/prismats_S002_noci.csv` (simulovaný formát: UTF-8 s BOM, hlavička 5 řádků `klíč;hodnota` (pacient, datum narození, přístroj, SN, období), prázdný řádek, pak tabulka s `;` a desetinnou čárkou: `Datum; Doba užití [h:mm]; AHI [1/h]; Únik medián [l/min]; Únik P95 [l/min]; Tlak medián [hPa]; Tlak P90 [hPa]; Zvlhčovač`. **Tlak v hPa → převést na cm[H2O]**. 365 nocí sedí s reportem S002: 292 užito, 291 ≥ 4 h) | noční data; sloupce mapovat v YAML podle prvního skutečného exportu |

✅ **Import hotový (#26):** `POST /api/v1/imports` s `kind=prismacloud` (prismaTS CSV) nebo `kind=airview` → náhled (MPI jméno + datum narození, souhrn adherence, návrh signálního kódu VZP, nároky na komponenty, posledních 14 nocí, varování `unit_converted`, `short_history`, `duplicate_nights`, `out_of_range`) → `confirm` zapíše noci `{pid}-papnight-{yyyymmdd}`, souhrn `{pid}-papsum-{yyyymmdd}` a Provenance. Kód: `app/importers/pap.py`, `app/services/pap_import.py`. Ověřeno nad IRIS: S002 = 365 nocí, 291 ≥ 4 h (79,7 %) → 99979.

V datech VoZP dominují **ResMed AirSense 10** a **Löwenstein prisma** ([15_DATA_VOZP.md](15_DATA_VOZP.md)): přesně tyto dva konektory pokryjí většinu pacientů.

Převod jednotek: hPa → cm H₂O (×1,01972), všechno v UCUM.

## 4. REDCap a Excel (sjednocení evidence)

- **REDCap:** CSV export (`record_id`, pole formulářů, `redcap_repeat_instrument`/`redcap_repeat_instance`). Náš datový slovník (podle ESADA) je v `data/vzory/redcap_datovy_slovnik.csv`, ukázkový export v `data/vzory/redcap_export_zaznamy.csv` ([18_ZJISTENO.md](18_ZJISTENO.md) §3). Mapování sloupců v `pi/backend/app/importers/mappings/redcap.yaml`.
- **Excel:** `.xlsx` evidence centra (libovolné sloupce) → mapování v UI nebo YAML. Vzor s nástrahami: `data/vzory/excel_evidence_spankove_centrum.xlsx`.
- **Postup:** načíst → mapovat na FHIR (Patient, Observation, Condition) → **MPI** (RČ, jméno + datum narození, viz [05](05_FHIR_MODEL.md) §6) → náhled duplicit a konfliktů → potvrzení → FHIR + Provenance (zdroj každé hodnoty).
- **Demo:** stejný pacient v REDCap i Excelu (jiný zápis jména, stejné RČ) → jeden záznam, konflikt výšky vyznačený.
- ✅ **Hotovo (#29):** `POST /api/v1/imports` s `kind=redcap` (CSV export) nebo `kind=excel` (.xlsx) → náhled po řádcích (`records[]`: MPI metoda a jistota, hodnoty, konflikty; v náhledu jen iniciály a rok narození) → `confirm` přidá k existujícímu `Patient` identifikátor zdroje (`sid/redcap-record`, `sid/excel-row`), konflikty zapíše jako `DetectedIssue` (data_mismatch) a Provenance; hodnoty ve FHIR nepřepisuje, nespárované řádky nezapíše. Konflikt = hodnota ze zdroje neodpovídá **žádné** zaznamenané hodnotě (REDCap nese vstupní ESS). Ověřeno nad IRIS: S001 má po obou importech identifikátory `redcap-record=1` i `excel-row=row-2` a jeden DetectedIssue „výška: excel 157 cm ≠ záznam 158 cm“. Mapování sloupců je v `app/importers/evidence.py` (YAML až pro druhé centrum).

## 5. Pacientská komunikace

> **Aktuální popis je v [19_UPOZORNENI_SMS.md](19_UPOZORNENI_SMS.md)**: SMS pacientovi po 3 nocích bez užití, zpráva lékaři po 5 nocích, souhlas pacienta, SMS brána, nastavení a testy. Níže je původní popis z #28.

Notifikace o nepoužívání přístroje: pravidlo `non_use` → `Communication` + záznam v pacientské aplikaci, simulovaná SMS/e-mail do logu (`deliveries` s `nis="sms-sim"`). V produkci SMS brána nemocnice a souhlas pacienta. ✅ `POST /api/v1/notifications/dispatch` (jednou denně na pacienta, lze pustit cronem) → `Communication` (médium SMS, `about` → Flag varování) do FHIR + SMS do `GET /api/v1/sim/sms-sim/inbox`; v aplikaci je zobrazí `GET /api/v1/patient-app/{token}/notifications` (#28).
