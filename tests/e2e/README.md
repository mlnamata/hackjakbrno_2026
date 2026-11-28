# E2E testy (Playwright)

Testy běží proti **běžícímu** webu (lokálně nebo produkce), samy nic nespouštějí. 15 testů, asi 95 sekund.

```bash
cd tests/e2e && npm ci
E2E_BASE_URL=https://somnoflow.reachout.cz \
E2E_DOCTOR_PASSWORD=… E2E_NURSE_PASSWORD=… E2E_DEMO=1 npx playwright test
```

| Proměnná | Význam |
|---|---|
| `E2E_BASE_URL` | adresa webu (výchozí `http://localhost:3000`) |
| `E2E_DOCTOR_USER`, `E2E_NURSE_USER` | přihlašovací jména (výchozí `lekar`, `sestra`) |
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
| `14-pristupnost` | axe-core: hlavní stránky bez porušení WCAG 2.1 A a AA ve světlém i tmavém režimu |
| `12-tablet-nastaveni` | tablet nastavený v Nastavení čeká, personál mu z kiosku otevře dotazník, po vyplnění se vrátí do čekání; stejný název = jeden tablet; nedostupný tablet (409) se dá odebrat |
| `11-ai-navrh` | AI návrh sekce zprávy je odlišený, finalizace čeká na potvrzení lékařem, původ uvádí model |
| `13-aplikace-pomucky` | mobilní aplikace pacienta: moje hodnoty, žádost o pomůcky, sestra ji na Přehledu označí „Připraveno“, pacient vidí stav |
| `15-vyhledani-pacienta` | pop-up Vyhledání pacienta (Alt+P): lokální registr podle příjmení a RČ (jen pseudonym a maska, žádné jméno ani celé RČ), otevření detailu, kmenový registr (NIS) podle RČ |
| `16-dotazniky-pacienta` | dotazníky ve složce pacienta (seznam, detail s 8 odpověďmi); tablet bez hesla si pamatuje režim |
| `17-aplikace-qr` | QR kód aplikace v detailu pacienta, odkaz otevře aplikaci s návodem „Přidat na plochu“, nový odkaz starý zneplatní |
| `18-identita-obcana` | aplikace pacienta: přihlášení přes Identitu občana (simulace), zapamatování v telefonu, odhlášení, cizí identita odmítnuta |
| `19-denik-pacienta` | pacient v aplikaci zapíše nemoc do deníku, lékař ji vidí ve složce pacienta |
| `20-pomucky` | katalog pomůcek: nahrání obrázku výrobku, předepsání masky pacientovi, žádost z aplikace se označí „připraveno“ |
| `22-tablet-prihlaseni` | tablet zapnutý na přihlašovací stránce bez hesla, zapamatování, dotazník od personálu, návrat do čekání |
| `24-kalendar-souvislosti` | objednávka v kalendáři ukáže další vyšetření pacienta (spánkové centrum, jiná oddělení z NIS) a upozornění |
| `27-omluvene-noci` | „Jsem nemocný/á“ v aplikaci, omluvené noci ve složce pacienta, „Už jsem zdravý/á“ |
| `28-poznamky` | poznámky pacienta: soukromou personál nevidí, sdílenou vidí lékař ve složce |
| `29-zpravy-pacienta` | pacient pošle zprávu s fotkou, sestra odpoví v „Zprávy pacientů“, pacient vidí upozornění a odpověď |
| `30-email-souhlas` | pacient zadá e-mail jen se souhlasem, čeká na ověření; neplatný ověřovací odkaz se nepřijme |
| `07-offline-fronta` | výpadek sítě při vyplňování → fronta v tabletu → odeslání po obnovení spojení |

Lokálně bez Pi: backend s `DATA_SOURCE=bundles` (viz [web/README.md](../../web/README.md)), web s `DOCTOR_PASSWORD`, `NURSE_PASSWORD`, `DEMO_MODE=1`. Testy zapisují do dat (pacient S900, import a zprávy S001), jsou ale opakovatelné.

Výsledek každého běhu zapiš do R.U.Ch T1 nebo do issue #7.

Spouštěj s `--trace off`. Výsledek každého běhu napiš do R.U.Ch T1.

## Tablet a dotazník (`tablet.mjs`)

Celý tok tabletu na iPadu (820×1180 i na šířku), QR na telefonu a dotazník z pacientské aplikace. Potřebuje jen knihovnu `playwright`.

```bash
node tests/e2e/tablet.mjs
E2E_BASE_URL=https://somnoflow.vercel.app NURSE_PASSWORD=… node tests/e2e/tablet.mjs
```

Ověřuje: předání zamčeného tabletu sestrou, 8 otázek po jedné (dvojí klepnutí nepřeskočí otázku), validaci výšky/váhy a BMI s desetinnou čárkou, úpravu odpovědi z rekapitulace, skóre ESS, zamčení po dokončení a blokaci tlačítka Zpět, odemčení heslem (špatné heslo odmítne), zápis do přehledu, offline frontu (odeslání bez sítě a doslání po obnovení), jednorázový QR odkaz (kiosk pozná vyplnění, použitý a neplatný odkaz se neotevře) a to, že dotazník z pacientské aplikace patří pacientovi z aplikace.
