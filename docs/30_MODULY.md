# 30 Moduly dlouhodobého sledování (platforma)

> Kód: `pi/backend/app/modules/` (popis modulu, souhrn, registr), `app/routers/modules.py` (`GET /modules`,
> `GET /patients/{id}/modules`), web `components/module-cards.tsx`. Syntetická data NIV: `scripts/generate_synthetic.py`
> (`NIV_PATIENTS`, S080–S082). Testy: `tests/test_modules.py`, E2E `28-moduly-niv`.

## Myšlenka
ClinicFlow vznikl pro spánkové centrum FN Brno, ale většina aplikace na diagnóze nezávisí. Je to **platforma pro dlouhodobé domácí sledování**, spánek je první modul.

| Společné pro všechny obory (beze změny) | Dodá modul |
|---|---|
| pacienti, MPI, napojení na NIS přes konektory, FHIR | konektor cloudu přístroje → denní `Observation` |
| přihlášení, role, správce uživatelů | měření (kódy a jednotky UCUM) |
| pacientská aplikace, SMS, souhlasy, připomínky kontrol | pravidlo užívání (adherence) |
| dotazníky (tablet, QR, mezi kontrolami), kalendář | prahy pro nálezy, každý se zdrojem a stavem ověření |
| tvorba a ukládání dokumentů, ePoukaz s kontrolou, export | (volitelně) oborový dotazník a šablona zprávy |

## Jak přidat obor (checklist)
1. **Konektor cloudu**: zapíše jeden den/noc jako `Observation` `{pid}-{kód}-{yyyymmdd}` s komponentami (stejný tvar jako PAP noci, docs/05 §2). Import ze souboru už platforma má (náhled → potvrzení lékařem → FHIR + Provenance).
2. **Záznam v `app/modules/registry.py`**: `Module(id, label, day_code, usage_metric, min_hours, good_pct, metrics, thresholds, clouds, applies)`.
3. **Prahy se zdrojem**: `Threshold(..., source=..., verified=False)`. Dokud práh neověří odborník, UI ho označí „práh k ověření“. Klinickou logiku počítá deterministický kód s testy, ne AI (AGENTS.md §3).
4. **Testy**: pravidla modulu (`tests/test_modules.py`) a syntetický pacient s příběhem.
5. Web se nemění: detail pacienta ukáže kartu modulu (užívání po dnech, průměry, grafy, nálezy) sama.

Spánkové statistiky (kohorta, srovnání s VoZP, podobní pacienti) počítají jen pacienty s dg. G47.3 (`is_sleep_patient`), aby se obory nemíchaly.

## Ukázkový druhý modul: domácí neinvazivní ventilace (NIV)
Nejbližší obor: stejní výrobci a cloudy jako PAP (ResMed AirView, Löwenstein prismaTSlab), podobná data. Měření: užití za noc, SpO2 průměr, dechový objem, dechová frekvence, únik, tlak IPAP. Prahy jsou **návrh k ověření s pneumologem**: užívání ≥ 4 h v 70 % nocí (převzato z PAP), SpO2 < 88 %, frekvence > 25/min, únik > 40 L/min. Tři syntetičtí pacienti: S080 dobrá léčba, S081 nízká SpO2, S082 špatné užívání a únik.

Další kandidáti: domácí oxygenoterapie (oximetrie, doba užití koncentrátoru), diabetes (CGM: LibreView, Dexcom; denní agregace), srdeční selhání (domácí tlak a váha).

## Regulace
Software, který z dat vyvozuje klinická upozornění, je podle MDR (EU 2017/745, pravidlo 11) pravděpodobně zdravotnický prostředek. Každý nový modul rozšiřuje určený účel, proto ho přidáváme s ověřenými prahy, testy a jako podporu rozhodnutí lékaře (nálezy jsou pozorování, ne doporučení léčby).

## Pro pitch (návrh slidu, Claude-4)
**„Spánek je první modul.“** ClinicFlow je platforma pro dlouhodobé domácí sledování: pacient, NIS, aplikace, SMS, dotazníky, dokumenty a ePoukaz jsou hotové jednou. Nový obor = konektor cloudu + měření + ověřená pravidla. Ukázka v demu: domácí ventilace (pacientka S081, nízká SpO2) běží na stejné platformě, beze změny webu.
