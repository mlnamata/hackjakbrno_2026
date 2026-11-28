# E2E smoke testy (Claude-4)

Playwright proti lokálnímu webu (`http://localhost:3000`) nebo produkci (`E2E_BASE_URL=https://….vercel.app`).

Minimální sada (issue „E2E smoke“):
1. `GET /api/v1/health` přes Vercel → `status: ok`, `fhir: ok`
2. Tablet: vyplnit ESS (8 odpovědí) → skóre se zobrazí → pacient je v dashboardu
3. Import Nox S001 (`nox_S001_pg.json` → kompletní tabulka 1:1; `nox_S001_psg.json` → varování `tst_mismatch`) → potvrdit → zpráva → odeslat do NIS-A i NIS-B → obě schránky mají zprávu
4. Worklist obsahuje varování `non_use`

Spouštěj s `--trace off`. Výsledek každého běhu napiš do R.U.Ch T1.
