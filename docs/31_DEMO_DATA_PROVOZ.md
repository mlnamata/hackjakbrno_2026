# 31 Provozní demo data (aby šlo vše vyzkoušet jako v ostrém provozu)

> Kód: `pi/backend/app/seed/demo_state.py` (spouští se při startu po kalendáři), přepínač `DEMO_STATE_SEED` (výchozí zapnuto).
> Test: `pi/backend/tests/test_demo_state.py`.

Syntetická FHIR data (`scripts/generate_synthetic.py`) obsahují klinická data: pacienty, diagnostiku, noci z přístroje, ESS, termíny. Ve stavové databázi na Pi ale v ostrém provozu postupně vznikají další věci, které v demu chyběly. Seed je doplní **jednou** (příznak `demo_state_seeded` v tabulce `settings`). Je deterministický a všechny údaje jsou vymyšlené.

| Co | Kolik | K čemu to je |
|---|---|---|
| Telefony se souhlasem se SMS | asi 80 % pacientů | SMS připomínky, potvrzení účasti „OK“, dotazníky mezi kontrolami. **Čísla +420 999 …** (rozsah v ČR nepřidělený) a jen při `SMS_PROVIDER=sim`, takže demo nikdy nepošle SMS skutečnému člověku |
| Předpisy pomůcek z katalogu | každý pacient na PAP: při výdeji přístroje, dlouhodobí i roční výměna | portál nabízí „Naposledy: maska …, velikost M“ a „stejné jako minule“ |
| Žádosti o pomůcky | 6 otevřených, 2 připravené, 4 vyřízené, 1 zamítnutá | seznam žádostí a hloubka výpisu (aktivní / 30 / 90 dní / vše) |
| Zprávy pacientů | 5 vláken, 3 čekají na odpověď | Zprávy pacientů, odznak nepřečtených |
| Sdílené poznámky | 5, z toho 3 „Na kontrolu“ | kontrolní list před návštěvou, složka pacienta |
| Deník | 4 zápisy (maska, špatný spánek, cesta) | složka pacienta; schválně bez „nemoci“, která mění adherenci |
| Dotazníky před kontrolou | asi 2/3 pacientů s kontrolou do 7 dní | kontrolní list, karta dotazníků |
| Potvrzení účasti | termíny za 1–4 dny: část „OK“, část čeká, část nejasná odpověď | kalendář (✓ OK / čeká na OK / ? odpověď) |

Znovu naplnit: smazat databázi stavu (`DB_PATH`) nebo řádek `demo_state_seeded` v `settings` a restartovat backend. V ostrém provozu nastavit `DEMO_STATE_SEED=0` a `CALENDAR_DEMO_SEED=0`.
