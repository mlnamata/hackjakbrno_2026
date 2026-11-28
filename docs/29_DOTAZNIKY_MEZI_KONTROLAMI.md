# 29 Dotazníky mezi kontrolami

> Kód: `pi/backend/app/domain/followup.py` (plán a nálezy), `app/routers/followup.py` (API, SMS),
> web `components/patient-followup.tsx` (detail pacienta). Testy: `tests/test_followup.py`, E2E `25-dotazniky-mezi-kontrolami`.

## Proč
Mezi ročními kontrolami lékař neví, jak se pacientovi daří. Pacient na PAP proto dostává **každých 90 dní** (4× ročně, `FOLLOWUP_INTERVAL_DAYS`, 0 = vypnuto) SMS s odkazem do své aplikace na dotazník spavosti (ESS). U kontroly lékař vidí celý rok najednou a může z toho vyvodit důsledky.

## Jak to běží
- Kolo = začátek terapie + k × 90 dní. SMS odejde jednou za kolo v rámci `POST /notifications/dispatch` (automaticky podle `NOTIFY_AUTORUN`), jen s telefonem a souhlasem pacienta a s `PUBLIC_BASE_URL`.
- Neposílá se, když je kolo už vyplněné (ESS do 14 dní před termínem se počítá), nebo když je kontrola do 21 dní (tam jde dotazník před kontrolou, docs/22).
- Lékař může poslat odkaz hned: detail pacienta → **Poslat dotazník teď** (porota ne).

## Co lékař vidí (detail pacienta → Dotazníky mezi kontrolami)
Každé kolo za 12 měsíců: stav (vyplněno / nevyplněno / čeká), ESS, adherence (% nocí ≥ 4 h) a reziduální AHI za 30 nocí před vyplněním (bez dat z přístroje „údaj chybí“), graf ESS za rok a nálezy:

| Kód | Kdy | Zdroj prahu |
|---|---|---|
| `ess_eds` | poslední ESS ≥ 11 | Johns 1991, docs/05 §4.1 |
| `ess_worse` / `ess_better` | změna ESS o ≥ 3 b. proti prvnímu kolu v roce | MCID ESS ~2–3 b. (Patel 2018); **návrh, ověřit u MVDr. Pavlacké** |
| `eds_despite_adherence` | ESS ≥ 11 i při adherenci ≥ 70 % | docs/05 §4.4 |
| `low_adherence` | adherence < 70 % v některém kole | docs/05 §4.4 |
| `unanswered` | 2 a více nevyplněných kol po sobě | |

Nálezy počítá deterministický kód, ne AI, a jsou to pozorování, ne doporučení léčby. Syntetická data mají kola z aplikace (`scripts/generate_synthetic.py`, `followup_ess`), na Pi je potřeba data znovu vygenerovat a nahrát.
