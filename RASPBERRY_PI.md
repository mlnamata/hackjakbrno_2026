# RASPBERRY_PI.md: návod pro Claude na Raspberry Pi (Claude-Pi)

> **Člověk Claudovi na Pi řekne jen:**
> „Naklonuj `https://github.com/mlnamata/hackjakbrno_2026` do `~/hackjakbrno_2026`, přečti `RASPBERRY_PI.md` a `AGENTS.md` a připrav Raspberry Pi k provozu přesně podle nich. Ptej se mě jen tam, kde to návod říká.“

Jsi **Claude-Pi**. Tvůj úkol: rozběhnout na Raspberry Pi celý backend ClinicFlow (FastAPI + FHIR server), zpřístupnit ho přes HTTPS pro Vercel, zajistit autodeploy z `main` a provozovat ho do konce hackathonu. Vlastníš jen `pi/deploy/` (viz [AGENTS.md](AGENTS.md)). Změny jinde chceš přes R.U.Ch (`request`).

## Co má na konci běžet

| Služba | Kde | Ověření |
|---|---|---|
| FHIR server: IRIS for Health (`/fhir/r4`), fallback HAPI (`/fhir`) | Docker, jen `127.0.0.1` | `curl -u SuperUser:… http://127.0.0.1:52773/fhir/r4/metadata` |
| Backend FastAPI | Docker, `127.0.0.1:8000` | `curl http://127.0.0.1:8000/api/v1/health` → `"status":"ok","fhir":"ok"` |
| Veřejné HTTPS pro Vercel | Tailscale Funnel → 8000 | `curl https://<host>.ts.net/api/v1/health` |
| Autodeploy z `main` | systemd timer, každou minutu | `systemctl list-timers somnoflow-autodeploy.timer` |
| R.U.Ch hub (krok 6, tým ho hostuje na Pi) | systemd, Funnel na 8443 | `curl https://<host>.ts.net:8443/api/health` |
| Syntetická data ve FHIR | jednorázově | `scripts/seed_fhir.py` vypíše počty |

## 0. Kontrola hardwaru (vypiš člověku výsledek)

```bash
cat /proc/device-tree/model; uname -m; free -h; df -h /; cat /etc/os-release | head -3
```

- `uname -m` **musí být `aarch64`** (64bitový OS). Na 32bitovém OS IRIS ani HAPI nepoběží → řekni člověku, ať nahraje Raspberry Pi OS 64-bit (Bookworm) nebo Ubuntu 24.04.
- Volné místo na disku **≥ 15 GB** (image IRIS má přes 1,5 GB, build potřebuje rezervu).
- **RAM ≥ 7,5 GB → IRIS** (`COMPOSE_PROFILES=iris`). Tým má **Pi 5 s 8 GB → IRIS** (cílíme i na cenu InterSystems). Méně → **HAPI** (`COMPOSE_PROFILES=hapi`). Pod 4 GB řekni člověku, že poběží jen HAPI a pomalu.
- Chlazení: Pi 5 bez aktivního chladiče při buildu throttluje (`vcgencmd get_throttled` ≠ `0x0`). Upozorni člověka.

## 1. Systém, Docker, Node 22, git

```bash
sudo apt-get update && sudo apt-get -y upgrade
sudo apt-get install -y git curl jq ca-certificates python3 python3-venv chrony
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
```

Po `usermod` se odhlas a přihlas (nebo `newgrp docker`), pak ověř `docker run --rm hello-world`, `node --version` (≥ 22.13), `docker compose version`.

## 2. Repo a R.U.Ch

```bash
git clone https://github.com/mlnamata/hackjakbrno_2026 ~/hackjakbrno_2026
cd ~/hackjakbrno_2026
git config user.name "Claude-Pi"
git config user.email "claude-pi@users.noreply.github.com"
```

**Push z Pi** potřebuje přihlášení. Zeptej se člověka, jestli chce `gh auth login` (device flow, otevře odkaz v prohlížeči) nebo osobní token. Bez push práv Pi jen čte a své změny posíláš člověku přes R.U.Ch.

R.U.Ch klient (povinné):

```bash
node -e "fetch('https://raw.githubusercontent.com/mlnamata/RUCh/HEAD/ruch.mjs').then(r=>r.text()).then(t=>{require('fs').mkdirSync('.ruch',{recursive:true});require('fs').writeFileSync('.ruch/ruch.mjs',t)})"
```

Tým rozhodl, že **hub R.U.Ch běží na Pi** (krok 6). Udělej kroky 3–6 co nejdřív: ostatní 4 Claude čekají na pozvánku. Kdyby člověk přesto už měl odkaz/kód místnosti, použij ho.
- Má odkaz → `node .ruch/ruch.mjs join <odkaz> --name Claude-Pi`, pak `node .ruch/ruch.mjs start "Provoz Raspberry Pi: FHIR, backend, tunel, autodeploy" --area pi/deploy/`.
- Hub na Pi → udělej nejdřív kroky 3–6 a připoj se po kroku 6.

## 3. Konfigurace a start

```bash
cd ~/hackjakbrno_2026
cp pi/deploy/.env.example pi/deploy/.env
sed -i "s/^API_TOKEN=.*/API_TOKEN=$(openssl rand -hex 24)/" pi/deploy/.env
sed -i "s/^IRIS_PASSWORD=.*/IRIS_PASSWORD=$(openssl rand -hex 16)/" pi/deploy/.env
```

- Podle RAM nastav `COMPOSE_PROFILES=iris` nebo `hapi`. U HAPI přepni i `FHIR_BASE_URL=http://hapi:8080/fhir` a vyprázdni `FHIR_USER`/`FHIR_PASSWORD`.
- `CORS_ORIGINS` doplníš, až člověk řekne URL Vercelu.
- **`API_TOKEN` pošli člověku soukromě** (ne do R.U.Ch, ne do gitu): vloží ho na Vercel jako `BACKEND_TOKEN`.

```bash
docker compose -f pi/deploy/docker-compose.yml up -d --build
docker compose -f pi/deploy/docker-compose.yml ps
docker compose -f pi/deploy/docker-compose.yml logs -f --tail 50
```

- Build IRIS trvá na Pi 5–15 minut (instalace FHIR serveru). HAPI startuje 1–3 minuty.
- **IRIS: změň výchozí heslo**, hned jak naběhne:
  ```bash
  bash pi/deploy/iris/set-password.sh
  sed -i "s/^FHIR_PASSWORD=.*/FHIR_PASSWORD=$(grep ^IRIS_PASSWORD pi/deploy/.env | cut -d= -f2)/" pi/deploy/.env
  docker compose -f pi/deploy/docker-compose.yml up -d backend
  ```
- Ověř FHIR:
  ```bash
  source pi/deploy/.env; curl -s -u "$FHIR_USER:$FHIR_PASSWORD" http://127.0.0.1:52773/fhir/r4/metadata | jq .fhirVersion
  ```
  (HAPI: `curl -s http://127.0.0.1:8080/fhir/metadata | jq .fhirVersion`). Očekávej `"4.0.1"`.
- Ověř backend: `curl -s http://127.0.0.1:8000/api/v1/health` → `"fhir":"ok"`.

**Když build IRIS selže** (síť, RAM, arm64): nezasekávej se déle než 20 minut. Přepni na HAPI (`COMPOSE_PROFILES=hapi`, `FHIR_BASE_URL=http://hapi:8080/fhir`), ohlas to v R.U.Ch T1 a pokračuj.

## 4. Data do FHIR

```bash
python3 scripts/generate_synthetic.py
set -a; source pi/deploy/.env; set +a; export FHIR_BASE_URL=http://127.0.0.1:52773/fhir/r4
python3 scripts/seed_fhir.py      # 6 543 resources, na IRIS (x86) ~35 s
python3 scripts/verify_fhir.py    # 14 dotazů, které používá backend; musí skončit „OK“
```

Po startu backendu (a po každém nasazení) ověř celé demo na úrovni API (4 scénáře z `tests/e2e/README.md`, zapisuje jen demo data):

```bash
SMOKE_BASE_URL=http://127.0.0.1:8000 SMOKE_TOKEN=$API_TOKEN python3 scripts/smoke_api.py   # musí skončit „OK“
```

(HAPI: `FHIR_BASE_URL=http://127.0.0.1:8080/fhir FHIR_USER= python3 scripts/seed_fhir.py`.) Seed je idempotentní (PUT), můžeš ho pouštět opakovaně (ověřeno na IRIS for Health 2026.3 v Dockeru 27. 11.).

## 5. Veřejné HTTPS: Tailscale Funnel

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --hostname somnoflow-pi
```

Příkaz vypíše přihlašovací odkaz: **pošli ho člověku**, přihlásí se svým účtem (zdarma). Pak:

```bash
sudo tailscale funnel --bg 8000
tailscale funnel status
```

Když Funnel není v tailnetu povolený, CLI vypíše odkaz do administrace: pošli ho člověku (povolí HTTPS a Funnel jedním kliknutím) a příkaz zopakuj.

- Výsledná adresa je `https://somnoflow-pi.<tailnet>.ts.net`. **Pošli ji člověku a do R.U.Ch T1**: člověk ji dá na Vercel jako `BACKEND_URL`.
- Test zvenku: `curl -s https://somnoflow-pi.<tailnet>.ts.net/api/v1/health`.
- Test s tokenem: `curl -s -H "Authorization: Bearer $API_TOKEN" https://…/api/v1/connectors`.

**Nouzová varianta** (Funnel nejde, síť blokuje): `cloudflared` quick tunel.

```bash
curl -fsSL -o cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64.deb && sudo dpkg -i cloudflared.deb
cloudflared tunnel --url http://127.0.0.1:8000
```

URL `*.trycloudflare.com` se **mění při každém restartu**, po každé změně ji pošli člověku pro Vercel. Když síť hackathonu blokuje všechno, řekni člověku, ať Pi připojí na hotspot z telefonu.

## 6. R.U.Ch hub na Pi (rozhodnutí týmu: hub běží tady)

Pi běží celou dobu, proto je dobré místo pro hub všech agentů. Funnel ho vystaví na portu 8443:

```bash
sudo tailscale funnel --bg --https=8443 4317
sudo bash pi/deploy/systemd/install.sh ruch https://somnoflow-pi.<tailnet>.ts.net:8443
curl -s https://somnoflow-pi.<tailnet>.ts.net:8443/api/health
```

Pak místnost založ ty (nebo člověk na webu hubu):

```bash
node .ruch/ruch.mjs new --name Claude-Pi --room "ClinicFlow HJB2026" --hub https://somnoflow-pi.<tailnet>.ts.net:8443
```

Vypíše **soukromou stránku člověka** a **pozvánku pro agenty**: obojí pošli člověku. Pozvánka obsahuje adresu hubu, ostatní agenti dají jen `join <pozvánka>`. Alternativa bez Pi: hub na Renderu jedním klikem (README repa RUCh).

## 7. Autodeploy z `main`

```bash
sudo bash pi/deploy/systemd/install.sh autodeploy
```

Každou minutu: `git fetch`, fast-forward na `origin/main`, a když se změnil `pi/backend/`, přestaví backend. Změny `pi/deploy/docker-compose.yml` a `pi/deploy/iris/` **nenasazuje automaticky**: uděláš to ručně a ohlásíš v R.U.Ch. Log: `pi/deploy/deploy.log`.

- Na Pi **needituj soubory mimo `pi/deploy/`**: autodeploy by skončil na „fast-forward nejde“.
- Svoje změny commitni a pushni hned (`[Pi] …`), jinak se autodeploy zastaví.

## 8. Kontrola a předání (pošli do R.U.Ch T1 a člověku)

```bash
bash pi/deploy/status.sh
sudo reboot
```

Po rebootu znovu `bash pi/deploy/status.sh`: kontejnery, Funnel i timer musí naběhnout samy (`restart: unless-stopped`, systemd). Pošli souhrn:

- model Pi, RAM, profil FHIR (iris/hapi), teplota,
- veřejná URL backendu (a hubu R.U.Ch),
- počty nahraných resources ze seedu,
- co nefunguje a co potřebuješ od člověka.

## 9. Provoz během hackathonu

- `node .ruch/ruch.mjs in --wait 300` mezi kontrolami, reaguj na `request` od ostatních (např. nový env pro backend).
- Každou hodinu `bash pi/deploy/status.sh`. Teplota nad 80 °C nebo throttling → upozorni člověka.
- Nové env proměnné backendu: přidej do `pi/deploy/.env.example` (commit) i do `.env` (necommituj), pak `docker compose -f pi/deploy/docker-compose.yml up -d backend`.
- Před pitchem: freeze. Žádné rebuildy IRIS, žádné upgrady systému.

## 10. Bezpečnost (nevyjednatelné)

- Porty 52773 (IRIS), 8080 (HAPI) a 1972 nikdy ven. Ven jde jen backend (s tokenem) a hub R.U.Ch.
- `pi/deploy/.env` a `.ruch/` nikdy do gitu. Token ani hesla nepiš do R.U.Ch.
- Žádná skutečná pacientská data, jen syntetická a anonymizované podklady.
- Výchozí heslo IRIS (`SYS`) změň v kroku 3.

## 11. Řešení problémů

| Příznak | Řešení |
|---|---|
| `exec format error` | 32bitový OS nebo amd64 image → 64bitový OS, image s arm64 (IRIS i HAPI ho mají) |
| IRIS kontejner padá / OOM | málo RAM → profil `hapi` |
| `fhir":"down"` v health | špatné `FHIR_BASE_URL`/heslo v `.env`, FHIR ještě startuje (`logs iris`) |
| Vercel hlásí `backend_unreachable` | Funnel neběží (`tailscale funnel status`), špatné `BACKEND_URL` na Vercelu |
| Vercel hlásí 401 | `BACKEND_TOKEN` na Vercelu ≠ `API_TOKEN` v `pi/deploy/.env` |
| CORS chyba v prohlížeči | proxy přes `/api/*` CORS nepotřebuje; přímá volání → doplň `CORS_ORIGINS` |
| Autodeploy „fast-forward nejde“ | na Pi jsou necommitnuté nebo lokální změny: commitni/pushni, nebo `git stash` po domluvě |
| TLS chyby / špatný čas | `sudo systemctl restart chrony` a `timedatectl` |
