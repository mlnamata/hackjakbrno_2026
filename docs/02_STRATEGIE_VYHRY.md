# 02 · Strategie výhry

## 1. Pravděpodobná kritéria a jak je naplníme

Přesná kritéria HJB 2026 doplň z briefingu do [14_CHECKLIST.md](14_CHECKLIST.md). Do té doby optimalizujeme na průnik typických kritérií (HJB, Rakathon, InterSystems):

| Kritérium | Co porota chce vidět | Náš důkaz v demu |
|---|---|---|
| **Splnění zadání / klinická hodnota** | všechny 4 body slidu 5, reálné potíže FN Brno | checklist slidu 5 na jednom slidu + živě všechny 4 body; body z konzultace (varování, pacientská aplikace, REDCap/Excel) |
| **Funkčnost prototypu** | běží naživo, ne mockup | produkční URL, porotci vyplní ESS na svém telefonu, data se objeví v dashboardu |
| **UX** | lékař a sestra se zorientují za pár sekund, pacient Ø 60 let zvládne tablet | velká tlačítka, jedna otázka na obrazovku, worklist seřazený podle naléhavosti |
| **Standardy a interoperabilita** | FHIR, nezávislost na NIS | FHIR R4 v IRIS, HL7 v2 pro AMIS, přepnutí NIS jedním kliknutím, FHIR export |
| **Dopad a realizovatelnost** | čísla, cesta k pilotu | 1 200 h/rok, 35–100 tis. Kč/přístroj, VoZP: 29,9 % bez aktivity ve 2. roce; běží na Pi on-prem, NIS-agnostické |
| **Zodpovědnost (data, AI)** | GDPR, člověk rozhoduje | pseudonymizace, AI jen návrh s Provenance, CI kontrola, že v repu není platné RČ |
| **Prezentace** | jasný příběh, čas | **3 min**, QR na prvním slidu, 3 živé ukázky, žádné technické žvatlání |
| **InterSystems (souběžná cena, cílíme)** | GenAI/FHIR na IRIS | IRIS for Health na Pi jako FHIR server + IRIS Vector Search: podobní pacienti a hledání ve zprávách (Gemini embeddingy) |

## 2. Wow momenty (v tomto pořadí v pitchi)

1. **„Vyplňte si to sami.“** QR na slidu, porotci vyplní ESS na telefonu, za 20 s je vidí v dashboardu (živý počet odpovědí).
2. **„Tabulka 1:1.“** Import reportu Nox a zpráva s kompletní tabulkou, tlačítko „Kopírovat do AMIS“, vloží se přesně.
3. **„Systém si všiml.“** Varování na nesoulad TST v originálních datech FN Brno (skutečný nesoulad v jejich podkladu).
4. **„Přístroj za 100 tisíc leží ve skříni.“** Worklist: 3 noci bez přístroje, pacient už dostal upozornění v aplikaci.
5. **„Zítra jiný NIS.“** Přepínač NIS-A → NIS-B, stejná zpráva odejde jednou jako HL7 v2, podruhé jako FHIR.
6. **„Běží na tomhle.“** Raspberry Pi zvednuté nad hlavu: celé spánkové centrum on-prem, data neopouštějí nemocnici.

## 3. Co NEdělat

- Žádná AI diagnostika ani „doporučení léčby“ (MDR riziko, porota by to rozporovala).
- Žádné sliby, které demo neukáže („napojíme se na AirView API“ → řekni „import exportu, v produkci API výrobce“).
- Žádné skutečné osobní údaje, ani na slidech.
- Nepřepálit rozsah: P0 a P1 dokonale, P2 jen když zbyde čas.

## 4. Taktika na místě

- **Konzultace dřív než porota:** v sobotu dopoledne ukázat MVDr. Pavlacké M1 průchod, doptat čísla ([00_ZADANI.md](00_ZADANI.md) §4), její citát do pitche („to bychom chtěli zítra“).
- **InterSystems mentoři:** ukázat IRIS FHIR na Pi, zeptat se, co oceňují, zvážit vektorové vyhledávání.
- **Zkouška pitche 3×** se stopkami, jednou s výpadkem sítě (offline režim).
- **Odevzdání o 30 min dřív**, než je uzávěrka.
