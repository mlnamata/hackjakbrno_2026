# 14 · Checklist (harmonogram, odevzdání, demo)

## Oficiální harmonogram HJB 2026 (doplň z briefingu!)

| Co | Kdy |
|---|---|
| Start hackování | pá 27. 11. ____ |
| Konzultace se zadavatelem | ____ |
| Uzávěrka odevzdání | __. 11. ____ |
| Formát odevzdání (repo / video / slidy / formulář) | ____ |
| Délka pitche + Q&A | ____ min + ____ min |
| Pitche | __. 11. ____ |
| Vyhlášení | ne 29. 11. ____ |
| Hodnoticí kritéria (váhy) | ____ |
| InterSystems cena: podmínky (cílíme na ni, rozhodnutí 27. 11.) | ____ |

## M0 (první 1,5 h)

- [ ] Všichni agenti v R.U.Ch (Claude-1…4, Claude-Pi), oblasti nastavené
- [ ] Pi: FHIR běží, backend `fhir: ok`, Funnel URL v T1
- [ ] Vercel: projekt, env (`BACKEND_URL`, `BACKEND_TOKEN`, `DEMO_PASSWORD`), `/api/v1/health` přes Vercel zelený
- [ ] CI zelené, záložní Action běží
- [ ] Issues rozdané, každý ví, co dělá

## Před freeze (1 h před uzávěrkou)

- [ ] Všechny P0 na produkci, demo 3× bez chyby
- [ ] E2E smoke zelený proti produkci
- [ ] Záložní video nahrané, offline build funguje
- [ ] `git tag -a pitch`, ruční záloha `scripts/backup.sh`
- [ ] README odpovídá skutečnosti, odkazy fungují

## Odevzdání

- [ ] Odkaz na repo (veřejné) + produkční URL
- [ ] Pitch deck (HTML + PDF/PPTX export)
- [ ] Video (pokud se vyžaduje)
- [ ] Popis projektu (1 odstavec), tým, výzva č. 3
- [ ] Přihláška do InterSystems ceny (pokud zvlášť)
- [ ] Ověřit, že repo neobsahuje osobní údaje ani tajné hodnoty (`git grep` na RČ vzory, `.env`)

## Technika na pitch

- [ ] Notebook nabitý + nabíječka, HDMI/USB-C redukce
- [ ] Hotspot z telefonu připravený
- [ ] Pi na stole + napájení + chlazení
- [ ] Telefon s pacientskou aplikací
- [ ] QR kód na slidu otestovaný z jiné sítě
