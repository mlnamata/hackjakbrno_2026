# 06 · Konektory a importy

Vše, co přichází zvenku nebo odchází ven, jde přes konektor. Jádro SomnoFlow zná jen FHIR a neutrální objekty (`ClinicalReport`, `ImportPreview`).

## 1. NIS (výstup zpráv a výsledků)

| Konektor | Simuluje | Formát | Soubor |
|---|---|---|---|
| **NIS-A** | současný AMIS | HL7 v2.5.1 `ORU^R01` (MSH, PID, OBR, OBX NM pro hodnoty, OBX TX pro text zprávy) + text v neproporcionálním písmu pro vložení | `pi/backend/app/connectors/nis_a_hl7v2.py` ✅ |
| **NIS-B** | budoucí NIS | FHIR R4 `transaction`: Composition + DocumentReference (text, PDF) + Observation | `pi/backend/app/connectors/nis_b_fhir.py` ✅ |
| MDTcore | jiný FHIR systém (Rakhaton2026) | FHIR R4 souhrn spánku | `connectors/mdtcore.py` (P2, [07](07_KOMPATIBILITA_MDTCORE.md)) |

**Přidání nového NIS:** nová třída s `id`, `name`, `description`, `send_report(report) -> Delivery` + registrace v `connectors/registry.py`. V produkci HL7 v2 přes MLLP nebo integrační engine (InterSystems HealthShare/Ensemble, Mirth), FHIR přes REST s OAuth2.

**Demo:** stránka `/integrace`: přepínač aktivního NIS a dvě schránky vedle sebe (`GET /sim/{nis}/inbox`).

## 2. Diagnostika: Nox (PG NOX T3, PSG)

- **Vstup v demu:** „digitální export“ (JSON/CSV) odvozený 1:1 z reportu S001 (`data/extrahovano/S001_*.json`, připraví Claude-1 jako `data/vzory/nox_S001_pg.json`, `…_psg.json`).
- **V produkci:** Noxturnal exportuje reporty jako **PDF** (výchozí), HTML nebo RTF, signály jako EDF/EDF+ a tabulky přes Export v datových pohledech ([18_ZJISTENO.md](18_ZJISTENO.md) §1). Hlavní cesta je **PDF report → parser**, tabulkový export jako doplněk.
- **Výstup:** `DiagnosticReport` + `Observation` na každý řádek tabulek: respirační události (celkem / na zádech / na boku / počet), SpO₂ a TF, architektura spánku (min, % TST), arousal, PLMS.
- **Validace:** součet stadií vs. TST (v S001 nesoulad 313,4 vs. 353 min), chybějící sloupce poloh, rozsahy hodnot (SpO₂ 50–100, AHI 0–150).
- **PDF → FHIR:** text-based PDF → `pdfplumber` tabulky; sken → OCR `tesseract` (`ces`) nebo AI extrakce (P2), vždy s kontrolou lékařem.

## 3. Domácí PAP: prismaCLOUD (Löwenstein) a AirView (ResMed)

**Přenos dat ze stroje na cloud:** přístroj (prisma, AirSense) má modem nebo SD kartu → data noc co noc do cloudu výrobce → lékař vidí v portálu. Dnes se report tiskne a přepisuje. SomnoFlow: konektor stáhne export (v produkci API/partner integrace výrobce, v demu import souboru nebo tlačítko „Synchronizovat cloud“ nad simulátorem).

| Zdroj | Vstup v demu | Data |
|---|---|---|
| prismaCLOUD | report „PŘEHLED“ (S002, `data/extrahovano/S002_kontrola_PAP.json`) + CSV nocí (syntetické) | nastavení (CPAP 7 hPa, softPAP), užití, AHI, oAI/cAI/oHI/cHI, únik medián/P95, tlak medián/P90, zvlhčení |
| AirView | compliance export (soubor pro Excel) v demu jako CSV (simulovaný formát: date, usage_hours, ahi, leak_95, pressure_95); v produkci AirView Extract (XML) nebo AirView Exchange (API přes integrační tým ResMed) | totéž; podrobná data drží AirView jen 30 dní (AirSense 11: 90) → import aspoň týdně |
| prismaTS | **CSV export terapeutických dat** + PDF reporty (z PC softwaru k prisma přístrojům) | noční data; sloupce mapovat v YAML podle prvního skutečného exportu |

V datech VoZP dominují **ResMed AirSense 10** a **Löwenstein prisma** ([15_DATA_VOZP.md](15_DATA_VOZP.md)): přesně tyto dva konektory pokryjí většinu pacientů.

Převod jednotek: hPa → cm H₂O (×1,01972), všechno v UCUM.

## 4. REDCap a Excel (sjednocení evidence)

- **REDCap:** CSV export (`record_id`, pole formulářů, `redcap_repeat_instrument`/`redcap_repeat_instance`). Náš datový slovník (podle ESADA) je v `data/vzory/redcap_datovy_slovnik.csv`, ukázkový export v `data/vzory/redcap_export_zaznamy.csv` ([18_ZJISTENO.md](18_ZJISTENO.md) §3). Mapování sloupců v `pi/backend/app/importers/mappings/redcap.yaml`.
- **Excel:** `.xlsx` evidence centra (libovolné sloupce) → mapování v UI nebo YAML. Vzor s nástrahami: `data/vzory/excel_evidence_spankove_centrum.xlsx`.
- **Postup:** načíst → mapovat na FHIR (Patient, Observation, Condition) → **MPI** (RČ, jméno + datum narození, viz [05](05_FHIR_MODEL.md) §6) → náhled duplicit a konfliktů → potvrzení → FHIR + Provenance (zdroj každé hodnoty).
- **Demo:** stejný pacient v REDCap i Excelu (jiný zápis jména, stejné RČ) → jeden záznam, konflikt výšky vyznačený.

## 5. Pacientská komunikace

Notifikace o nepoužívání přístroje: pravidlo `non_use` → `Communication` + záznam v pacientské aplikaci, simulovaná SMS/e-mail do logu (`deliveries` s `nis="sms-sim"`). V produkci SMS brána nemocnice a souhlas pacienta.
