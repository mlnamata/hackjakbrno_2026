# 20 · Demo režim pro porotu

Porota si SomnoFlow může sama vyzkoušet bez hesla, na syntetických datech a s omezenými právy. Doplňuje scénář z [12](12_PITCH_A_DEMO.md): tam mluví tým, tady klikají porotci.

## 1. Zapnutí a vypnutí

| Co | Jak |
|---|---|
| **Zapnout** | je zapnuto ve výchozím stavu (tlačítko „Přihlásit do dema“ na přihlášení a stránka `/demo`), nic nastavovat nemusíš |
| **Vypnout** | na Vercelu nastavit `DEMO_MODE=0` a nasadit znovu. Už vydané demo cookies okamžitě přestanou platit. |

S `DEMO_MODE=0` stránka `/demo` stále jde otevřít (pacientský dotazník a aplikace fungují, ty jsou veřejné tokenem), tlačítko „vstoupit do kliniky“ je ale vypnuté a API vrací 404. **Po soutěži demo vypnout**, protože vpouští kohokoli bez hesla.

## 2. Kudy porota vstoupí

- **`/demo`**: úvodní stránka s průvodcem ve 4 krocích, QR kódem dotazníku pro telefon, odkazy na soubory k nahrání. QR kód na slidu může vést sem (`/demo`) nebo přímo na `/dotaznik`.
- **Přihlašovací stránka** (`/prihlaseni`) má při zapnutém demu tlačítko **Vstoupit jako porota (demo)**.
- Demo relace trvá **6 hodin**, pak se porotce přihlásí znovu jedním klikem.

## 3. Co porota může a nemůže

Role „demo“ vidí a zkouší vše jako lékař na syntetických datech, ale:

| Může | Nemůže |
|---|---|
| prohlížet přehled, pacienty, grafy, výzkum, integrace | otevřít **Nastavení** (správa, stav hesel, konfigurace) |
| vyplnit dotazník (tablet, telefon, QR) a vidět ho v „Nové dotazníky“ | spustit rozesílání SMS (`/notifications/dispatch`) |
| nahrát soubor, uvidí náhled s varováním o nesouladu a potvrdí import | zadávat nebo mazat **telefony pacientů** (osobní údaje) |
| vytvořit zprávu, finalizovat, odeslat do NIS-A i NIS-B, přepnout NIS | použít správcovská API (`/api/admin/*`), vytvářet pacientské tokeny |
| přečíst zprávy pro lékaře, vyřídit varování | |

Oprávnění jsou v `web/src/lib/auth.ts` (`can()`), vynucuje je `web/src/proxy.ts`. Ověřeno požadavky na API: správa a SMS vrací 403.

## 4. Doporučený průchod (stejný jako na stránce `/demo`)

1. **Dotazník**: porotce na telefonu vyplní ESS a výšku s váhou. Skóre a BMI se spočítají samy.
2. **Klinika**: po vstupu uvidí odpověď v kartě „Nové dotazníky od pacientů“ a počítadlo ušetřeného času.
3. **Import**: nahraje `nox_S001_psg.json` ze stránky `/demo` (nebo `nox_S001_pg.json`). Systém pacienta přiřadí a upozorní na **nesoulad TST ≠ součet stadií**. Potvrdí a vznikne zpráva.
4. **NIS**: zpráva se finalizuje a odešle do NIS-A (HL7 v2) a NIS-B (FHIR), v části Integrace NIS jsou vidět obě schránky.

Soubory k nahrání jsou syntetické kopie `data/vzory/*` v `web/public/demo-soubory/` (Nox PG a PSG pro S001, prismaTS pro S002, AirView pro S011). Žádní skuteční pacienti.


### Varianta s tabletem (dvě zařízení, docs/24 §8)

1. Na tabletu (iPad) při přihlášení zaškrtnout **Toto zařízení je tablet** a zadat název, např. „Porota“ (nebo po vstupu: **Dotazník pro pacienta** → **Nastavit toto zařízení jako tablet**). Tablet čeká.
2. Na notebooku: **Dotazník pro pacienta** → vybrat pacienta → u tabletu „Porota“ **Otevřít na tomto tabletu** (nebo „Demo“). Dotazník se na tabletu otevře sám.
3. Po vyplnění a „Hotovo“ se tablet vrátí do čekání, odpověď je v Přehledu v „Nové dotazníky od pacientů“.

Lékař stejný tablet nastaví v **Nastavení → Tento tablet**. Ověřují E2E `12-tablet-rezim` a `13-tablet-nastaveni`.

## 5. Příprava před hodnocením

- [ ] Demo je zapnuté výchozím stavem (nesmí být `DEMO_MODE=0`); `https://<adresa>/demo` se otevře a tlačítko „Jsem lékař“ není šedé.
- [ ] Raspberry Pi odpovídá: Nastavení → Přístupy → řádek „Raspberry Pi“ je zelený (jinak web ukazuje jen vzorová data a **ukládání nefunguje**, viz [web/README](../web/README.md)).
- [ ] Jednou projít celý postup z §4 samostatně.
- [ ] QR kód na slidu vede na `/demo`, ověřit z telefonu na mobilních datech.
- [ ] Demo se zapisuje do skutečných dat (pacient S900 pro dotazníky, import a zprávy S001). Mezi skupinami porotců data nemažeme, opakování je bezpečné, zprávy dostávají nová ID.

## 6. Když něco nejde

| Příznak | Příčina a řešení |
|---|---|
| Tlačítko „Přihlásit do dema“ nefunguje | je nastaveno `DEMO_MODE=0` nebo se po změně neprovedl Redeploy |
| Po vstupu hlášení „offline data“ | Pi je nedostupné, viz [RASPBERRY_PI.md](../RASPBERRY_PI.md). Dotazník na telefonu se ukládá v zařízení a odešle se po obnovení spojení. |
| Porotci přesměruje na úvodní stránku se `?zakazano=1` | otevřeli část, kterou demo nesmí (Nastavení) |
| Dotazník „odkaz už byl použit“ | `/dotaznik` (bez tokenu) je demo token a nevyprší. Chyba znamená, že odkaz pochází z kiosku (jednorázový). |

## 7. Záloha bez sítě a bez Raspberry Pi (offline demo)

Když selže Wi-Fi nebo Pi, jde demo pustit z notebooku bez jakéhokoli serveru. Web zobrazuje vzorová data z kontraktu (`web/public/mock`, S001, S002, S011 plus seznam 62 pacientů) a simuluje odeslání do NIS i import:

```bash
cd web && npm ci && npm run build:offline && npx next start -p 3000
```

Ověřeno: všech 13 stránek (Přehled, Pacienti a detaily S001/S002/S011, Kiosk, Import, Integrace, Výzkum, editor zprávy, tablet, aplikace pacienta, `/demo`) se načte bez chyby a bez backendu. Omezení:

- Nic se neukládá do FHIR. Dotazník na tabletu se zachová v paměti zařízení a po výsledku ukáže „odpovědi jsou uložené v tabletu“.
- Zapisovací akce (vyřízení varování, zápis telemetrie) hlásí chybu. Import, zpráva a odeslání do NIS-A/NIS-B fungují jako simulace.
- Detaily pacientů jsou jen pro S001, S002 a S011.
- Při nastavených heslech (`DOCTOR_PASSWORD`) se po výpadku stále musí přihlásit. Na notebooku je prostě nenastavujte, přihlášení se vypne.
