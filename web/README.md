This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Role, kiosk a iPad

- **Přihlášení:** přihlašovací jméno a heslo, role se určí podle účtu (nevybírá se). Výchozí účty `admin` (`ADMIN_PASSWORD`, správce), `lekar` (`DOCTOR_PASSWORD`) a `sestra` (`NURSE_PASSWORD`), další v `STAFF_USERS` nebo je založí správce v aplikaci (Uživatelé, docs/27). Oprávnění v `src/lib/auth.ts`, vynucuje je `src/proxy.ts`. Bez hesel v prostředí je web otevřený (jen lokální vývoj).
- **Nastavení** (`/nastaveni`, jen lékař): stav backendu, kontrola nastavení přístupů, **Tento tablet** (název a přepnutí do režimu tablet), matice oprávnění.
- **Režim tablet (doporučeno pro iPad v ambulanci):** tablet se zapne jednou v menu profilu (dole v sidebaru) volbou „Toto zařízení je tablet“ a názvem (stejně jde i lékař v Nastavení → Tento tablet, sestra nebo porota přes Dotazník pro pacienta → „Nastavit toto zařízení jako tablet“ (`/tablet`)). Tablet si název pamatuje, hlásí se backendu každé 3 s a čeká. Personál v Dotazníku vybere pacienta a klikne „Otevřít na tomto tabletu“, dotazník se na tabletu otevře sám v zamčeném režimu a po „Děkujeme“ se tablet vrátí do čekání. Stejný název = stejný tablet. Ukončení: „Pro personál“ + heslo. Podrobně docs/24 §8.
- **Stálé tablety na pobočce (ručně):** sestra se přihlásí, otevře Dotazník (QR, tablet), vybere pacienta a dá „Předat tablet pacientovi“. Tablet se zamkne na dotazníku (tlačítko Zpět nikam nevede), po odeslání se výsledek za 12 s skryje a odemkne ho jen heslo sestry. Odpovědi se objeví v Přehledu lékaře. Při výpadku Wi-Fi se uloží v tabletu a odešlou se samy.
- **iPad:** v Safari „Sdílet → Přidat na plochu“ (aplikace pak běží na celou obrazovku), pro stálý provoz zapnout Řízený přístup (Nastavení → Zpřístupnění).
- **Lokální zkouška s backendem:** `python3 scripts/generate_synthetic.py`, v `pi/backend`: `DATA_SOURCE=bundles BUNDLES_DIR=../../data/synthetic/bundles DB_PATH=/tmp/somno.db API_TOKEN=devtoken uvicorn app.main:app`, ve `web`: `BACKEND_URL=http://localhost:8000 BACKEND_TOKEN=devtoken DOCTOR_PASSWORD=x NURSE_PASSWORD=y npm run dev`.

## Diagnostika spojení Vercel → Raspberry Pi

- Proxy `/api/*` při výpadku vrací `503 {"error":"backend_unreachable","code":…,"detail":…}` s českým popisem příčiny (adresa se nenašla, spojení odmítnuto, časový limit).
- Lékař vidí stejnou zkoušku v **Nastavení → Přístupy** (řádek „Raspberry Pi“, zelená = odpovídá, FHIR připojen).
- Postup oprav: [RASPBERRY_PI.md](../RASPBERRY_PI.md), tabulka „Vercel hlásí `backend_unreachable`“ (`tailscale funnel status`, shoda `BACKEND_URL` na Vercelu s adresou Funnelu, `BACKEND_TOKEN` = `API_TOKEN` v `pi/deploy/.env`).
- Bez dosažitelného Pi web zobrazuje vzorová data a hlásí „offline data“; ukládání (dotazníky, import, zprávy) nefunguje, dotazník na tabletu se ukládá do paměti zařízení a odešle se po obnovení spojení.

## Vzhled a tmavý režim

Vzhled (prosinec 2026, navazuje na docs/24_DESIGN.md): barvy ClinicFlow (klinická modrá `#1E4BB8`, chladně šedá), světlý chladný podklad, bílé karty se zaoblením a jemným stínem, plovoucí bílý sidebar, horní lišta s vyhledáním pacienta (Alt+P) a zvonkem, výrazně tučné titulky a čísla. Písmo Plus Jakarta Sans (`@fontsource-variable/plus-jakarta-sans`, funguje offline), ikony Phosphor v řezu duotone (`@phosphor-icons/react`, mapování v `components/icons.tsx`, importovat odtud); Atkinson Hyperlegible zůstává jako záloha a pro mono. KPI karty (`KpiCard` v `components/ui.tsx`) mají ikonu, štítek změny a variantu `featured` (tmavě modrá). Tíže OSA, adherence a AI mají dál oddělené barevné systémy. Tokeny a globální úpravy karet, tlačítek a polí jsou v `src/app/globals.css`, tmavý režim přepisuje i paletu Tailwindu (`.dark`). Pacientský tablet (`/dotaznik`, `/tablet`) a aplikace (`/pacient`) zůstávají vždy světlé.

### Účty personálu (produkce)

Přihlašuje se jménem a heslem, role se určí podle účtu. Hesla jsou jen ve Vercelu (`STAFF_USERS`, `DOCTOR_PASSWORD`, `NURSE_PASSWORD`), nikdy v gitu. Osoby jsou smyšlené (pilot, demo).

| Jméno | Kdo | Role |
|---|---|---|
| `horakova` | MUDr. Jana Horáková | lékař |
| `kral` | MUDr. Tomáš Král | lékař |
| `dvorakova` | Bc. Eva Dvořáková | sestra |
| `mala` | Lucie Malá, DiS. | sestra |
| `novotna` | Petra Novotná | sestra |
| `lekar`, `sestra` | výchozí účty | lékař, sestra |
