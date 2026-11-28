# 18 · Zjištěno: exporty přístrojů, prahy varování, REDCap

> Rešerše 27. 11. 2026 (zadavatelka tyto technické detaily znát nemusí). Zdroje jsou dole. Co je označené „ověřit“, ověří tým u výrobce nebo v aktuální příručce.

## 1. Jaká data umí přístroje a cloudy vydat

| Systém | Co umí exportovat | Jak to použijeme |
|---|---|---|
| **Noxturnal** (Nox T3/A1, PG i PSG) | reporty **PDF** (výchozí), HTML, RTF; signály **EDF/EDF+**; tabulková data přes tlačítko Export v datových pohledech (formát ověřit, pravděpodobně CSV/text) | **PDF report → parser** (textové PDF z Noxturnalu) + volitelně import tabulkového exportu. EDF neparsujeme (surové signály, není potřeba pro zprávu). |
| **prismaTS** (Löwenstein, PC software k přístrojům prisma) | **CSV export terapeutických dat** (tlačítko „CSV-Export“ v seznamu importů), **PDF reporty**, export databáze | **CSV → noční data** (užití, AHI, únik, tlak), PDF jako záloha. Sloupce CSV ověřit na prvním exportu (konektor má mapování v YAML). |
| **prismaCLOUD** (Löwenstein, telemonitoring) | **PDF report** (náš podklad S002 „PŘEHLED“ 1/11), **CSV seznam pacientů** (od verze 2.25), terapeutická data se exportují přes prismaTS | report PDF → parser (S002), seznam pacientů CSV → párování |
| **ResMed AirView** | **Compliance export** (soubor pro Excel, menu Business → Compliance exports), **AirView Extract** (jednosměrný XML export), **AirView Exchange** (API, přes integrační tým ResMed); podrobná data jen **30 dní** (AirSense 11: 90 dní) | demo: compliance export (XLSX/CSV); produkce: AirView Exchange/Extract. Import aspoň **týdně**, jinak podrobná data zmizí. |
| **myAir / prisma JOURNAL** | pacientské aplikace (ne klinická cesta) | nepoužíváme |

**Přenos dat ze stroje na cloud:** přístroje mají modem (AirSense, prisma s prismaCONNECT) nebo SD kartu → data noc co noc do cloudu výrobce → konektor ClinicFlow. **HL7 ani GDT rozhraní prismaTS/prismaCLOUD jsme v dokumentaci nenašli**, proto stavíme na exportech (CSV/PDF/XML) a v produkci na API výrobců.

## 2. Prahy varování (výchozí hodnoty, konfigurovatelné)

| Varování | Výchozí pravidlo | O co se opírá |
|---|---|---|
| `non_use` | **3 noci po sobě < 4 h** (nebo bez dat) | ResMed AirView: upozornění „N dní po sobě“, příklady se spouští po 3 dnech; 4 h jako doporučené minimum (myAir, CMS) |
| `non_use` v **prvních 30 dnech** | **2 noci po sobě < 4 h** | AASM 2019: telemonitoring v úvodním období terapie (doporučení 9, podmíněné, střední kvalita důkazů); vzorec užívání se ustálí během prvních 2–4 dnů / prvního týdne (Weaver & Grunstein, Sawyer) |
| `low_adherence` | **< 70 % nocí ≥ 4 h za 30 dní** (riziko 50–70 %, nedostatečná < 50 %) | běžná definice adherence (CMS); zpráva FN Brno „≥ 4 h: 80 % → compliance plná“ |
| `residual_ahi` | **reziduální AHI > 10/h 3 noci po sobě** | ATS 2013 (příklad prahu, doporučuje název „AHI flow“), myAir upozorňuje při AHI > 10/h; ATS i pozdější studie: prahy nejsou validované → **varování k posouzení, ne diagnóza** |
| `high_leak` | ResMed: **únik P95 > 24 l/min 3 noci po sobě**; Löwenstein: **podíl s vysokým únikem > 10 % za 7 dní** (metrika přístroje) | výrobci definují únik různě (ATS); 24 l/min = hranice „large leak“ ResMed (ověřit v AirView) |
| `missing_data` | **7 dní bez dat** z cloudu | AirView drží podrobná data jen 30 dní; včasné zjištění výpadku modemu |
| `visit_due` | **1. kontrola 1–3 měsíce po zahájení, pak 1× ročně** | Úhradový katalog VZP (podmínky CPAP: kontrola compliance a efektivity z paměti přístroje) |
| `ess_worse` | ESS **≥ 3 body** nad posledním | klinicky významná změna ESS ~2–3 body (ověřit, Patel 2018) |

Další fakta z Úhradového katalogu VZP: přístroj se **zapůjčuje**, úhrada **1× za 10 let**, přístroj musí mít **paměť pro kontrolu compliance**, při nedostatečném užívání se podává **návrh na odebrání přístroje**, indikovat smí jen **akreditovaná pracoviště ČSVSSM**. To přímo podporuje náš worklist varování a návrh signálních kódů.

## 3. REDCap: pole a soubory

Veřejně dostupná šablona REDCap pro spánkovou apnoe neexistuje. Navrhli jsme vlastní **datový slovník podle evropského registru ESADA** (antropometrie, komorbidity, léky ATC, ESS, AHI/ODI/SpO2/T90, typ studie PG/PSG, léčba, kontroly) a formulářů FN Brno, s proměnnými užívání z veřejných datasetů sleepdata.org (APPLES, HomePAP).

| Soubor | Obsah |
|---|---|
| `data/vzory/redcap_datovy_slovnik.csv` | **importovatelný datový slovník REDCap** (52 polí, formuláře `identifikace`, `vstupni_vysetreni`, `ess`, `spankova_studie`, `terapie`, `kontrola` [opakovaný]), včetně výpočtů BMI a ESS a validací |
| `data/vzory/redcap_export_zaznamy.csv` | export záznamů (S001, S002, S010–S012) ve formátu REDCap |
| `data/vzory/excel_evidence_spankove_centrum.xlsx` | „ruční“ Excel evidence: jiný zápis jména a RČ, **konflikt výšky u S001** (157 vs. 158), pacient bez RČ → demo sjednocení a ručního párování |
| `scripts/make_vzory_redcap.py` | generátor těchto souborů z FHIR dat (jména a RČ sedí s FHIR, RČ jsou fiktivní) |

Mapování REDCap → FHIR: `identifikace` → Patient (identifier RČ, name, birthDate, gender), `vstupni_vysetreni` → Observation (vital-signs, exam) + Condition (komorbidity), `ess` → QuestionnaireResponse + Observation `ess-total`, `spankova_studie` → DiagnosticReport + Observation, `terapie` → Device + DeviceUseStatement, `kontrola` → Observation `pap-adherence-30d` + případně Flag (signální kód).

## Zdroje

- Noxturnal: [Noxturnal Manual 2.7 (formáty reportů PDF/HTML/RTF, export tabulek)](https://support.noxmedical.com/hc/en-us/article_attachments/202617869/Noxturnal_Manual_-_Version_2.7_-_EN.pdf), [Nox: EDF import/export](https://noxmedical.com/citrix/), [Nox Product Portfolio (PDF export)](https://noxmedical.com/wp-content/uploads/2024/10/Nox-Product-Portfolio-Brochure-WEB.pdf)
- Löwenstein: [prismaTS PC Software User Manual (CSV export)](https://loewensteinmedical.com/media/user_upload/pdf/gebrauchsanweisung/prismaTS-PC-Software-user-manual-EN-CA-67981CA0g.pdf), [prismaCLOUD blog (CSV seznam pacientů, PDF report)](https://blog.prismacloud.com/en/)
- ResMed: [AirView Online Help (compliance export, 30/90 dní dat)](https://document.resmed.com/documents/products/data-management/airview/e-help/airview_e-help_row_eng.pdf), [AirView Integration Solutions (Exchange API, Extract XML)](https://document.resmed.com/documents/epn/10110364r1%20AirView%20Integration%20Solutions%20Brochure%20EMEA%20ENG%20LOW%20page2.pdf), [AirView: upozornění N dní po sobě](https://me.resmed.com/?p=46931), [myAir report guide (4 h minimum)](https://ap.resmed.com/hubfs/Technical%20Service/myAir%20Report%20Guide.pdf), [myAir HME brochure (AHI > 10/h)](https://document.resmed.com/documents/global/myAir_HME_Brochure.PDF)
- Doporučení: [AASM 2019 PAP guideline (Patil et al.)](https://pubmed.ncbi.nlm.nih.gov/30736887/), [AASM Guideline at a Glance](https://aasm.org/wp-content/uploads/2019/02/TreatmentOSAwithPAP-Guideline-at-a-Glance.pdf), [ATS 2013 statement: CPAP adherence tracking systems](https://member.thoracic.org/statements/resources/sleep-medicine/tracking-systems.pdf), [validace prahů ATS (PMC6739917)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6739917/), [Weaver & Grunstein: adherence se ustálí v 1. týdnu (PMC2645251)](https://pmc.ncbi.nlm.nih.gov/articles/PMC2645251/)
- VZP: [Úhradový katalog VZP, metodika ZP (CPAP)](https://media.vzpstatic.cz/media/Default/dokumenty/ciselniky/zp/metodika_1139.pdf), [metodika 1067](https://media.vzpstatic.cz/media/Default/dokumenty/ciselniky/metodika1067.pdf), [metodika 1133](https://media.vzpstatic.cz/media/Default/dokumenty/ciselniky/zp/metodika_1133.pdf)
- Registr: [ESADA (ERJ 2011)](https://publications.ersnet.org/content/erj/38/3/635), [ESADA ERS CRC](https://publications.ersnet.org/content/erj/52/4/1801666), [sleepdata.org APPLES (proměnné CPAP adherence)](https://sleepdata.org/datasets/apples/variables/visit/related)
