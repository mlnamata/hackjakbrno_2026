# 15 · Data VoZP „Spánkové poruchy“ (jiná výzva HJB 2026, využitelná i pro nás)

## Co to je

Balík `Spánkové poruchy.zip` (~350 MB) od Vojenské zdravotní pojišťovny pro jinou výzvu Hack jak Brno 2026. Pseudonymizovaná data o **vykázané péči** pojištěnců, kteří prošli spánkovou diagnostikou (indexový výkon **25261** vícekanálová polygrafie nebo **25269** polysomnografie, diagnózy G47). Sledování **365 dní před a 730 dní po** indexovém výkonu, čas jen relativně (dny od indexu).

| Soubor | Řádků | Obsah |
|---|---|---|
| `HACKJABRNO_FAC_PACIENTI_SPANEK_ANONYM.csv` | 4 263 | pohlaví, věk při indexu, důvod a den zániku pojištění, indexový výkon a diagnóza, poskytovatel (pseudonym IČZ), kraj, odbornost |
| `HACKJABRNO_FAC_PECE_SPANEK_ANONYM.csv` | 1 960 439 | každá vykázaná položka: výkony, léky (HVLP/IPLP), zdravotnické prostředky, diagnózy (zobecněné), segment, odbornost, typ dokladu |
| `HACKJABRNO_FAC_HOSPITALIZACE_SPANEK_ANONYM.csv` | 5 660 | hospitalizace (délka, dny od indexu, hlavní dg, CZ-DRG kategorie) |
| `HACKJABRNO_FAC_LAZNE_SPANEK_ANONYM.csv` | 437 | lázeňská péče (indikační skupina, délka) |
| `…_datovy_slovnik.xlsx`, `…_ciselniky.xlsx` | | popis sloupců; číselníky (typ dokladu, typ výkonu, třídy dg, DRG, ZP/léky 111 950 položek, ATC, lázně) |

Formát: oddělovač `|`, kódování `cp1250`. Bonus podle slovníku: náklady lze dopočítat ze sazebníku výkonů (szv.mzd.gov.cz).

## Klíčová zjištění (agregáty, `data/externi/vozp_agregaty.json`)

| Ukazatel | Hodnota |
|---|---|
| Pacientů | 4 263 (70,4 % mužů, věk Ø 51,5 / medián 50) |
| Indexový výkon | PG 25261: 3 872 · PSG 25269: 391 |
| Dg G47.3 (spánková apnoe) | 95,8 % |
| Poskytovatelů (IČZ) | 58 |
| **Dostali přístroj CPAP/BiPAP** | 1 391 (32,6 %) |
| **Dny od diagnostiky k přístroji** | medián 85, 75. percentil 135 |
| **Bez příslušenství i telemetrie ve 2. roce** (přístroj v 1. roce, pojištěn do konce) | **393 z 1 315 = 29,9 %** → proxy přerušení terapie |
| Telemetrická kontrola **25268** (hrazený výkon) | 773 pacientů, 1 612 výkonů; jen 32,1 % pacientů s přístrojem |
| Titrace 25263 (AutoCPAP) / 25265 (celonoční) | 2 165 / 278 pacientů |
| Komorbidity | hypertenze 63,5 %, diabetes 26,5 %, obezita 10,5 %, fibrilace síní 8,0 %, deprese 5,8 % |
| Nejčastější přístroje | ResMed AirSense 10 (Elite, AutoSet), AirCurve 10, Löwenstein prisma SMART max |
| Signální kódy 99977–99979 | v datech VoZP nejsou (FN Brno je uvádí v příloze k žádosti, VoZP je nevykazuje) |

**Pozor na interpretaci:** „bez aktivity ve 2. roce“ je proxy (pacient mohl kupovat příslušenství sám, změnit poskytovatele…). V pitchi říkat „až“ a „ukazatel“, ne „přesně“. VoZP je mladší a mužská populace (vojáci), FN Brno uvádí Ø 60 let.

## Jak data použijeme

1. **Čísla do pitche** (viz [12](12_PITCH_A_DEMO.md) §3): rozsah problému nepoužívaných přístrojů, čekání na přístroj, nevyužitá telemetrie.
2. **Realistická syntetická kohorta:** rozložení věku, pohlaví a komorbidit (Claude-1, `scripts/generate_synthetic.py`).
3. **Benchmark v dashboardu** (`/vyzkum`, `GET /analytics/benchmark`): „vaše centrum vs. populace VoZP“ (adherence, doba k přístroji).
4. **Výzkumný modul:** ukázka, že stejný datový model (FHIR + kódy výkonů 2526x) umí pojmout i pojišťovenská data (Claim/ExplanationOfBenefit jako budoucí rozšíření).
5. **Validace pravidel:** přístroje ResMed + Löwenstein potvrzují volbu konektorů AirView + prismaCLOUD.

## Pravidla nakládání

- **Použití čísel z dat VoZP v pitchi a v aplikaci je povolené** (potvrdil tým 27. 11.).

- Surová data **nejsou v gitu** (veřejné repo, data poskytnutá pro hackathon). Na Pi je zkopíruj ručně do `~/data/vozp/` (`scp`), cesta mimo repo.
- Do repa jen agregáty za celou kohortu (žádná buňka s méně než 10 pacienty).
- Reprodukce: `python3 -I scripts/analyze_vozp.py /cesta/k/rozbalenemu/zipu data/externi/vozp_agregaty.json`.
