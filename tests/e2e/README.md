# E2E testy (Playwright)

Testy běží proti **běžícímu** webu (lokálně nebo produkce), samy nic nespouštějí. 12 testů, asi 50 sekund.

```bash
cd tests/e2e && npm ci
E2E_BASE_URL=https://somnoflow.reachout.cz \
E2E_DOCTOR_PASSWORD=… E2E_NURSE_PASSWORD=… E2E_DEMO=1 npx playwright test
```

| Proměnná | Význam |
|---|---|
| `E2E_BASE_URL` | adresa webu (výchozí `http://localhost:3000`) |
| `E2E_DOCTOR_PASSWORD`, `E2E_NURSE_PASSWORD` | hesla rolí (bez nich se použije `x`, vhodné jen při vypnutém přihlášení) |
| `E2E_DEMO=1` | zapnutý `DEMO_MODE`, spustí test role porota |
| `E2E_EXPECT_FHIR=1` | health musí hlásit připojený FHIR server |

| Soubor | Co ověřuje |
|---|---|
| `01-health` | `/api/v1/health` přes web (`status: ok`), přihlašovací stránka |
| `02-role` | lékař vs. sestra vs. porota: menu, 403 na správu, přesměrování z `/nastaveni` |
| `03-tablet-dashboard` | pacient vyplní dotazník na telefonu, lékař ho vidí v „Nové dotazníky“ |
| `04-worklist` | varování `non_use` ve worklistu, filtr závažnosti |
| `05-import-zprava-nis` | import Nox PSG → varování TST ≠ součet stadií → potvrzení → zpráva → odeslání do NIS-A i NIS-B → schránky |
| `06-kiosk-predani` | sestra předá zamčený tablet, tlačítko Zpět nevyvede, odemknutí heslem, použitý odkaz nejde znovu |
| `08-prijem-pacienta-nis` | příjem pacienta podle RČ z NIS-A (HL7 QRY^A19) i NIS-B (FHIR search): existující, nový, neznámý, bez jména v UI |
| `09-predkontrolni-dotaznik` | pacient vyplní dotazník před kontrolou, vybere komponenty, lékař ho vidí v přehledu |
| `07-offline-fronta` | výpadek sítě při vyplňování → fronta v tabletu → odeslání po obnovení spojení |

Lokálně bez Pi: backend s `DATA_SOURCE=bundles` (viz [web/README.md](../../web/README.md)), web s `DOCTOR_PASSWORD`, `NURSE_PASSWORD`, `DEMO_MODE=1`. Testy zapisují do dat (pacient S900, import a zprávy S001), jsou ale opakovatelné.

Výsledek každého běhu zapiš do R.U.Ch T1 nebo do issue #7.
