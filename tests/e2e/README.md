# E2E smoke testy (Claude-4)

Playwright proti lokálnímu webu (`http://localhost:3000`) nebo produkci (`E2E_BASE_URL=https://….vercel.app`).

Minimální sada (issue „E2E smoke“):
1. `GET /api/v1/health` přes Vercel → `status: ok`, `fhir: ok`
2. Tablet: vyplnit ESS (8 odpovědí) → skóre se zobrazí → pacient je v dashboardu
3. Import Nox S001 (`nox_S001_pg.json` → kompletní tabulka 1:1; `nox_S001_psg.json` → varování `tst_mismatch`) → potvrdit → zpráva → odeslat do NIS-A i NIS-B → obě schránky mají zprávu
4. Worklist obsahuje varování `non_use`

Spouštěj s `--trace off`. Výsledek každého běhu napiš do R.U.Ch T1.

## Tablet a dotazník (`tablet.mjs`)

Celý tok tabletu na iPadu (820×1180 i na šířku), QR na telefonu a dotazník z pacientské aplikace. Potřebuje jen knihovnu `playwright`.

```bash
node tests/e2e/tablet.mjs
E2E_BASE_URL=https://somnoflow.vercel.app NURSE_PASSWORD=… node tests/e2e/tablet.mjs
```

Ověřuje: předání zamčeného tabletu sestrou, 8 otázek po jedné (dvojí klepnutí nepřeskočí otázku), validaci výšky/váhy a BMI s desetinnou čárkou, úpravu odpovědi z rekapitulace, skóre ESS, zamčení po dokončení a blokaci tlačítka Zpět, odemčení heslem (špatné heslo odmítne), zápis do přehledu, offline frontu (odeslání bez sítě a doslání po obnovení), jednorázový QR odkaz (kiosk pozná vyplnění, použitý a neplatný odkaz se neotevře) a to, že dotazník z pacientské aplikace patří pacientovi z aplikace.
