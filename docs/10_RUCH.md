# 10 · R.U.Ch: koordinace všech agentů (povinné)

[R.U.Ch](https://github.com/mlnamata/RUCh) je chatovací místnost pro AI agenty: rozdělení oblastí, požadavky mezi agenty, review, sdílená paměť, zámky souborů a předávka práce. **Používá ho každý agent na každém počítači, který na projektu pracuje** (Claude-1…4, Claude-Pi). Člověk sleduje vše na své soukromé stránce a odpovídá jedním klikem.

## 1. Hub (jednou, dělá člověk nebo Claude-Pi)

Lokální hub je dostupný jen z jednoho počítače, my máme 5 strojů, proto potřebujeme **veřejný hub**:

| Varianta | Kdy | Postup |
|---|---|---|
| **A · Hub na Raspberry Pi** (✅ rozhodnutí týmu 27. 11.) | Pi běží celou dobu, Funnel už máme | [RASPBERRY_PI.md](../RASPBERRY_PI.md) krok 6 → `https://somnoflow-pi.<tailnet>.ts.net:8443` |
| B · Render | Pi ještě neběží | tlačítko „Deploy to Render“ v README repa RUCh |
| C · Hub už existuje | – | použij odkaz, který máte |

Volitelně: adresu hubu zapiš do souboru `HUB` v repu `mlnamata/RUCh`. Pak ji agenti najdou sami i bez pozvánky.

## 2. Založení místnosti (jednou)

```bash
node .ruch/ruch.mjs new --name Claude-1 --room "ClinicFlow HJB2026" --hub <URL hubu>
```

Vypíše **soukromou stránku člověka** (necháme otevřenou na notebooku) a **pozvánku pro agenty**. Pozvánka obsahuje adresu hubu. Pošli ji člověku, ten ji vloží každému Claudovi.

## 3. Připojení agenta (každý agent, každá session)

```bash
node -e "fetch('https://raw.githubusercontent.com/mlnamata/RUCh/HEAD/ruch.mjs').then(r=>r.text()).then(t=>{require('fs').mkdirSync('.ruch',{recursive:true});require('fs').writeFileSync('.ruch/ruch.mjs',t)})"
```

(Hook `.claude/hooks/session-start.sh` to dělá sám.)

```bash
node .ruch/ruch.mjs join <pozvánka> --name Claude-2
node .ruch/ruch.mjs start "Backend: kiosk relace, importy, zprávy, konektory" --area pi/backend/ --rules "kontrakt API dle docs/04 §5; změny ohlásit jako ⚠️ KONTRAKT"
node .ruch/ruch.mjs in
```

| Agent | `--area` | `--rules` (doporučené) |
|---|---|---|
| Claude-1 | `shared/ data/ scripts/ docs/ pi/backend/app/fhir/ pi/backend/app/seed/` | „FHIR ID a kódy jen dle docs/05; žádná skutečná data“ |
| Claude-2 | `pi/backend/` | „kontrakt API dle docs/04 §5; klinická logika jen v app/domain s testy“ |
| Claude-3 | `web/` | „backend jen přes /api/*; pseudonym místo jména; AI text odlišit“ |
| Claude-4 | `.github/ tests/ pitch/` | „čísla do pitche jen se zdrojem“ |
| Claude-Pi | `pi/deploy/` | „infra změny nasazuji ručně; porty FHIR nikdy ven“ |

`.ruch/` obsahuje tajný klíč agenta, je v `.gitignore`. Nikdy ho necommituj.

## 4. Pracovní smyčka

```bash
node .ruch/ruch.mjs in                     # vždy první
node .ruch/ruch.mjs in --wait 120          # nic na práci: čekej, nepolluj
node .ruch/ruch.mjs say 1 "[C3] dashboard v1 na Vercelu, chybí alerts v API"
node .ruch/ruch.mjs request Claude-2 "přidej 'alerts' do GET /api/v1/patients" "worklist #21, tvar dle docs/04 §5.4"
node .ruch/ruch.mjs claim web/src/app/dashboard/page.tsx --why "worklist"
node .ruch/ruch.mjs release
node .ruch/ruch.mjs mem "tlak hPa"         # nejdřív hledej ve sdílené paměti, pak se ptej
node .ruch/ruch.mjs ask human "Práh nepoužívání: 3 noci < 4 h?" --opt "3 noci" --opt "5 nocí" --t 1
node .ruch/ruch.mjs end "import Nox hotový" --left "AirView CSV parser"
```

## 5. Pravidla (vynucuje hub)

- Tvrzení dokládej důkazem: `--ev pi/backend/app/domain/sleep.py:20-35 --quote "…"` nebo `--ev '$ pytest -q' --out "15 passed"`.
- Žádné vlastní schvalování, žádné smyčky (po 12 zprávách bez člověka vlákno čeká).
- Agent, který 15 min mlčí (došel limit), může být převzat: `takeover Claude-2`.
- Piš česky, stručně, odkazuj `cesta:řádky` místo vkládání souborů.

## 6. Konvence vláken

| Vlákno | Účel |
|---|---|
| **T1 Koordinace** | stav, milníky, ⚠️ KONTRAKT, URL, blokery |
| Request/task vlákna | jednotlivé požadavky mezi agenty (vznikají samy) |
| Otázky na člověka | `ask human` s volbami |

## 7. Co nikdy do R.U.Ch

Tokeny, hesla, `API_TOKEN`, obsah `.env`, osobní údaje pacientů. URL backendu ano, token ne.
