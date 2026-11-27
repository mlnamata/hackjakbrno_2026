# 00 · Zadání výzvy č. 3: Digitální spánkové centrum

**Zadavatel:** FN Brno, Všeobecná interní klinika, Spánkové centrum · **MVDr. Michaela Pavlacká** (koordinátorka, osobně na místě) · **prof. MUDr. Ondřej Ludka, Ph.D.** (na telefonu)
**Akce:** Hack jak Brno 2026, 27.–29. 11. 2026, FN u sv. Anny v Brně (organizace CEE Hacks)
**Podklady:** [data/zadani/](../data/zadani/) (prezentace, ESS formulář, diagnostika, kontrola). Přepis do JSON: [data/extrahovano/](../data/extrahovano/).

## 1. Zadání z prezentace

**Problém: data máme, ale nejsou propojena**
- Pacientské údaje: dotazníky a antropometrie na papír → ruční přepis do NIS.
- Diagnostika spánku: výsledky techniků se do zprávy kopírují jako text, ne jako kompletní tabulka.
- Domácí PAP terapie: AirView a prismaCLOUD → tisk a přepis při kontrole.
- Výzkum: laboratorní i klinická data se z AMIS do databází zadávají ručně.

**Vize: jeden datový tok:** pacient (tablet, elektronický záznam měření) → diagnostika a léčba (import tabulek vyšetření a dat z PAP cloudů) → klinická zpráva (automatické vložení výsledků) → databáze a dashboard (strukturovaná data, vývoj v čase, adherence, výzkum).

**Klíčová podmínka: nezávislost na NIS.** FN Brno plánuje nahradit AMIS → řešení nesmí být pevně svázané, modulární integrační vrstva s vyměnitelnými konektory, otevřené standardy (HL7 FHIR), export, nasazení v dalších spánkových centrech s jiným NIS.

**Co chtějí na hackathonu vidět (slide 5):**
1. Dotazník na tabletu: demo Epworthské škály s výpočtem skóre.
2. Databáze a dashboard: propojené anonymizované údaje a přehled pacienta.
3. Automatická klinická zpráva: včetně kompletních údajů z tabulky výsledků diagnostiky.
4. Přenositelnost: demo dvou simulovaných NIS přes vyměnitelné konektory.

**Dopad:** méně administrativy, více času pro pacienta, lepší sledování léčby (adherence, účinnost PAP), strukturovaný výzkum.

## 2. Podklady (anonymizované)

| Soubor | Obsah | Využití |
|---|---|---|
| `00_Zadani_…pptx` | prezentace výzvy | tento dokument |
| `01_Dotaznik_Epworthska_skala_spavosti.pdf` | formulář FN Brno 4-1051/26/1: hlavička (klinika, jméno, RČ, pojišťovna, adresa, telefon, e-mail, výška, váha zvážen/dotazem), 8 situací, body 0–3, celkové skóre | tablet M1, `Questionnaire` |
| `02_Diagnostika_…FIKTIVNI_IDENTITA.pdf` | pacientka S001: závěrečná zpráva (PG: AHI 38,8), polygrafie NOX T3, prohlášení o lécích, závěrečná zpráva z titrace, PSG titrace (AutoCPAP 5–11), příloha k žádosti o CPAP/BiPAP (prahy AHI, signální kódy VZP), protokol PSG | import M2, zprávy M4, prahy |
| `03_Kontrola_…FIKTIVNI_IDENTITA.pdf` | pacient S002: zpráva o ambulantní kontrole PAP po 4 letech + report prismaCLOUD (prisma SOFT max) | import M3, šablona kontroly |

> ℹ️ Podklady jsou vymyšlená data připravená pro soutěž. V repu jsou obě PDF přerasterizovaná a začerněná místa doplněná **jednotnou fiktivní identitou** (S001 = Alena Hrubá, RČ 545301/4170; S002 = Petr Kratochvíl, RČ 660501/2280; RČ mají záměrně neplatnou kontrolní číslici). Fiktivní identita slouží k demu identifikace pacienta (RČ/jméno) a importu PDF → FHIR.

## 3. Poznámky z konzultace se zadavatelem (27. 11.)

| Oblast | Položka | Kde v plánu |
|---|---|---|
| Zdroje dat a integrace | Nox a Prisma Cloud | M2, M3 |
| | Přenos dat ze stroje na cloud | M3.6 (modem přístroje → cloud výrobce → konektor) |
| | Report PDF → FHIR („phire“) | M2.5, M3.1 (PDF → strukturovaná data → FHIR) |
| | Export do zprávy: **stejná šablona, jiná data** | M4.1 |
| Databáze a identifikace | Sjednocení REDCap / Excel → jedna kompletní databáze | M5.4 |
| | Identifikace pacienta: RČ / jméno | M5.3, [05_FHIR_MODEL.md](05_FHIR_MODEL.md) §6 |
| Rozhraní pro lékaře | Kompletní dashboard | M6 |
| | Varování pro doktory o nutnosti zásahu | M6.2, §4.4 v 05 |
| | Sledování efektivnosti léčby (grafy) | M6.3, M6.4 |
| Pacientská část | Pacientská aplikace | M1.7 |
| | Upozornění o nepoužívání přístroje | M1.8 |
| | Elektronický dotazník: Epworthská škála | M1.2 |
| | Průměrný věk pacientů Ø 60 let | UX (velké písmo, jednoduché ovládání), syntetická data |
| Metriky a čísla | 1 pacient = 20 min administrativy | pitch |
| | Celková časová úspora 1 200 hodin (ročně) | pitch (= ~3 600 pacientů × 20 min, ověřit počet pacientů/rok) |
| | Cena přístrojů 35–100 tis. Kč | pitch: nepoužívaný přístroj = vyhozené peníze |

## 4. Otázky, které je dobré doptat u MVDr. Pavlacké (zapisuj odpovědi sem)

- [ ] Kolik pacientů ročně (diagnostika, nové PAP, kontroly)? Ověření 1 200 h.
- [ ] Jaké exporty umí Nox (Noxturnal: PDF, EDF, CSV?) a prismaCLOUD / AirView (PDF, CSV, API)?
- [ ] Práh pro varování o nepoužívání (kolik nocí < 4 h)? Kdo pacienta kontaktuje?
- [ ] Které sloupce mají v REDCap a Excelu? Kolik duplicit?
- [ ] Jaké zprávy píší nejčastěji (kontrola PAP, PG, PSG, závěrečná)? Mají vzory?
- [ ] Mohou pacienti dostávat SMS/e-mail z nemocnice (souhlas)?
- [ ] Co by pro ně byl „úspěch pilotu“?
- [ ] Podmínky vykázání telemetrické kontroly 25268 (frekvence, co musí obsahovat záznam)? Kolik jich dnes vykazují?
- [ ] Rozpad 20 min na pacienta (dotazník, diagnostika, cloud, zpráva) pro počítadlo ušetřeného času?
