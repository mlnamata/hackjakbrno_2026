# 25 · Zadání pro logo a ikonu MediFlow

Podklad pro grafika nebo generátor obrázků.

> **Hotovo (15. 12. 2026):** projekt se jmenuje **MediFlow** a má finální logo: ikona „MF“ (M v barvě inkoustu `#151B1D`,
> F petrolejové `#4B8B9E`, pod nimi zelená linka `#2F6B55`) na světle šedomodré dlaždici `#DFE6EB`, vedle slovní značka
> „Medi“ + „Flow“ (Flow petrolejově). Předloha je `MediFlow-brand-assets/mediflow-logo-original.webp`, vektorové verze
> (světlá, tmavá, maskable, jen symbol) v `MediFlow-brand-assets/svg/`, ve webu `web/src/components/logo.tsx` s tokeny
> `--logo-bg`, `--logo-ink`, `--logo-teal`, `--logo-bar` v `globals.css`. Název se dává i před další moduly (MediFlow MDT).
> Text níže je původní zadání a zůstává pro historii.

## O projektu (pro kontext)

**MediFlow** je digitální spánkové centrum: software pro spánkovou ambulanci nemocnice. Propojuje v jednom datovém toku:

- dotazník spavosti, který pacient vyplní na tabletu v čekárně nebo na telefonu,
- výsledky spánkového vyšetření (polygrafie, polysomnografie),
- data z domácího přístroje na léčbu spánkové apnoe (CPAP), který pacient používá každou noc,
- automatickou lékařskou zprávu a přehled pro lékaře s varováním, kdo potřebuje zásah,
- mobilní aplikaci pro pacienta: své hodnoty, upozornění, žádost o nové pomůcky (maska, filtry).

Systém sbírá a připravuje, rozhoduje lékař. Je nezávislý na nemocničním informačním systému (připojuje se přes standard HL7 FHIR).

## Kdo ji uvidí

- lékaři a sestry spánkové ambulance (počítač, iPad),
- pacienti, průměrně kolem 60 let (ikona na ploše telefonu a tabletu),
- porota hackathonu a vedení nemocnice.

## Co má značka vyjadřovat

- **spánek a noc** (klid, odpočinek) a **dech / plynulý tok** (dýchání, tok dat, „flow“),
- důvěryhodnost a klid zdravotnického softwaru, ne hravou spotřebitelskou aplikaci,
- jednoduchost: pacient 60+ musí ikonu poznat na první pohled.

## Požadavky

| Co | Požadavek |
|---|---|
| Název | **MediFlow** (jedno slovo, velké S a F) |
| Barvy | hlavní **klinická modrá `#1E4BB8`**, bílá; doplňkově noční modrá `#0E1A33`, světle modrá `#A7B9DF`. Funguje i jednobarevně (bílá na modré, modrá na bílé) |
| Písmo k logotypu | **Atkinson Hyperlegible** (písmo aplikace, vysoká čitelnost), tučné |
| Ikona | čtverec se zaoblenými rohy, čitelná od **16 px** (favicon) do **512 px**; bez textu; motiv musí zůstat čitelný i v kruhovém výřezu (maskable ikona Androidu, bezpečná zóna 80 %) |
| Styl | plochý, geometrický, bez gradientů, stínů a 3D; max. 2 až 3 tvary |
| Nepoužívat | červený kříž, srdce, stetoskop, mozek, postel, logo FN Brno ani nemocnice, fotorealismus, typické „AI“ efekty (záře, mlhy) |
| Tmavý režim | ikona i logotyp musí fungovat na bílém i na tmavém podkladu `#111A2A` |

## Výstupy

- logo vodorovné (ikona + název) a samostatná ikona, ve **SVG**,
- ikona v PNG: 16, 32, 180 (Apple), 192 a 512 px a maskable 512 px s okrajem,
- obojí ve světlé a tmavé variantě.

Do aplikace patří: `web/public/icon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `web/src/app/favicon.ico` a kresba v `web/src/components/logo.tsx`.

## Připravené zadání pro generátor obrázků

**Ikona (EN, pro generátory fungují lépe):**

> Flat minimal app icon for "MediFlow", a sleep medicine clinic software. A simple geometric crescent moon combined with a single smooth flowing wave line that suggests calm breathing and a flow of data. White symbol on a solid clinical blue (#1E4BB8) rounded square. Vector style, 2–3 shapes, no gradients, no shadows, no text, no medical cross, no heart, no bed. Must stay recognizable at 16 px and inside a circular mask. Calm, trustworthy, healthcare.

**Logo s názvem:**

> Horizontal logo for "MediFlow": the icon (white crescent moon with a flowing breath wave on a clinical blue #1E4BB8 rounded square) on the left, the wordmark "MediFlow" in a bold, highly legible humanist sans-serif (like Atkinson Hyperlegible) in dark navy #0E1A33 on the right. Flat vector, generous spacing, white background, no gradients, no tagline.

**Varianty k vyzkoušení:** (1) měsíc + vlna, (2) písmeno „S“ tvořené vlnou dechu s měsícem v horní části, (3) tři vodorovné vlny, které se zklidňují (od nepravidelného dechu k pravidelnému).
