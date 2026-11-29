# Cinematic video ClinicFlow: designová specifikace

Scénář: [../03_VIDEO_CINEMATIC.md](../03_VIDEO_CINEMATIC.md). Režim video-shotcraft: **autonomní tvorba** (rozhoduje agent, scénář je závazný).

## 1. Produktový brief

| | |
|---|---|
| Co | ClinicFlow, digitální spánkové centrum: tablet, import z přístrojů, zprávy, konektory NIS, telemonitoring PAP, výzkum |
| Pro koho | člověk, který o hackathonu nic neví (porota, YouTube), bez řečníka |
| Hlavní myšlenka | „Jeden datový tok“: údaj vznikne jednou a dál teče sám, nic se nepřepisuje |
| Motiv | noční pás 30 buněk: na začátku prázdný, každou kapitolou se plní, na konci plný |
| Formát | 1920×1080, 30 fps, 2:50 (5100 f), titulky CZ vypálené, EN `.srt` |
| Data | jen vymyšlení pacienti: S001 Alena Hrubá (diagnostika), S011 Kateřina Pokorná (léčba doma); RČ s neplatnou kontrolní číslicí |
| Čísla | jen se zdrojem z docs/12 §3: 20 min administrativy (konzultace FN Brno), přístroj 35–100 tis. Kč (konzultace FN Brno), VoZP 4 263 pacientů |

### Rozhodnutí: požadavek → provedení

| Požadavek | Provedení | Proč |
|---|---|---|
| Playwright nahrávky | 2× ostré **snímky stavů** + `layout.json` s boxy prvků (ne `recordVideo`) | recordVideo je 1× a VP8, při zoomu 2× by text byl rozmazaný; mezi stavy prolínačka 6 f, kurzor a kliky kreslí Remotion |
| „Kopírovat do AMIS“ | v aplikaci je „Podepsat a odeslat“ do NIS-A / NIS-B | ukazujeme, co aplikace skutečně dělá |
| výběr pacienta v kiosku | snímek stránky „Dotazník pro pacienta“, relaci tabletu zakládá stejné API jako tlačítko | okno výběru se na produkci nenačítalo |
| fotka Raspberry Pi | ručně kreslené ploché schéma: obecný **server v nemocnici** s InterSystems IRIS a FHIR (hardware se nezmiňuje, rozhodnutí majitele 29. 11.) | schéma vysvětlí víc a nesvazuje řešení s konkrétním železem |
| papír a ruka v cold openu | ručně kreslený papírový dotazník ESS na tmavém stole, ticked perem, tři přepisy do formulářů | není to kopie stránky aplikace (Q1 povoluje), drží tón |
| hudba bez autorských práv | **vlastní syntéza** (numpy): ambientní plocha 75 BPM, D dur, jemné „klavírní“ tóny na doby | žádná licence třetí strany, plná kontrola nad dobami |
| dech a přístroj PAP | syntéza (filtrovaný šum + motor) | tamtéž |
| SFX | knihovna video-shotcraft (Mixkit, volné užití, viz `public/audio/LICENSE.txt`) | |
| voiceover | žádný, jen titulky | scénář počítá s titulky |

## 2. Vizuální jazyk (tokeny z `web/src/app/globals.css`)

- Písmo Atkinson Hyperlegible Next (400/700), čísla Atkinson Hyperlegible Mono.
- Barvy: primární `#1E4BB8`, jemná `#E8EEF9`, inkoust `#0E1A33`, tlumená `#5B6782`, linky `#DDE3EC`, plocha `#F4F6F9`, tmavé pozadí `#111A2A`, tmavá primární `#7EA2FF`, OK `#15703F`, pozor `#9A5300`, chyba `#B42318`, AI `#6B3FC4` čárkovaně.
- Tvar: rádius 10 px (karty), 8 px (ovládací prvky), **bez stínů, gradientů a glow**. Hloubka vzniká jen pohybem kamery (2.5D náklon při příchodu zařízení), ne efekty.
- Scény: kapitolní karty, cold open, schéma a závěr tmavé `#111A2A`; ukázky aplikace na jemné `#E8EEF9` s rámečkem zařízení (monitor, tablet, telefon) v barvě inkoustu.
- Zvýraznění prvku: čtyři rohové závorky `#1E4BB8` (2 px na obrazovce), žádné rozmazání pozadí.
- Kurzor: šipka `#0E1A33` s bílým lemem, klik = kroužek `#1E4BB8` 30 % (shodně s klipy v 02).

### Dynamika (preset „klidná péče“, dva body ke klinické profesionalitě)

| token | hodnota |
|---|---|
| hlavní délka pohybu | 30–36 f |
| easing | `bezier(0.45, 0, 0.2, 1)` (měkký start, velmi měkké dosednutí) |
| přestřel | 1.0 (žádné pružení) |
| prolínání stavů UI | 6 f |
| hold po klíčové informaci | ≥ 30 f, logo ≥ 36 f |
| rytmus | 75 BPM, 1 doba = 24 f, takt = 96 f; začátky kapitol na doby |

Tři slova: klidně, přesně, čitelně.

## 3. Funkce → záběr

| Funkce | Záběr | Karta video-shotcraft (gramatika) |
|---|---|---|
| tablet, ESS po jedné otázce | tablet ve rámu, otázky se zrychleně střídají, počítadlo 1/8…8/8 | rychlé střídání stavů (speed-ramp) |
| skóre ESS a BMI, lékař vidí hned | split: tablet vlevo, monitor vpravo, toast „Pacient odeslal dotazník“ | quad-split (2 pole) |
| import z Nox, nesoulad | monitor, kurzor na vzorový soubor, push-in na tabulku, závorky na „Nesoulad v datech“ | cursor-flyover + scanline-annotate-focus (závorky) |
| zpráva + AI návrh | scroll zprávy, zoom na fialový AI blok, klik „Potvrdit návrh“ | cursor-flyover |
| NIS-A / NIS-B | dvě schránky vedle sebe, stejná zpráva přijde synchronně | rychlé střihy na dobu |
| léčba doma | S011: noční pás s dírou → telefon pacienta → zpráva sestře → odpověď | přechod monitor ↔ telefon |
| výzkum | kohorta + srovnání s VoZP, Podobní pacienti | pomalý push-in |
| bezpečnost | schéma tablet/web → server v nemocnici (InterSystems IRIS · FHIR R4) → konektory, rámeček „síť nemocnice“ | draw-svg-trace (kreslené linky) |
| motiv | noční pás na kartách se plní 0 → 30 | value-stagger (postupné rozsvícení buněk) |

## 4. Časová osa (30 fps, 1 doba = 24 f)

| # | od | délka | kapitola | obsah |
|---|---|---|---|---|
| 0 | 0 | 360 | Cold open | tma, dech + PAP; papírový ESS, pero zaškrtává; tři přepisy stejných čísel do tří formulářů (1×, 2×, 3×); „20 minut.“ + věta + zdroj |
| 1 | 360 | 240 | Titul | symbol (EKG vlna + hvězdy) se nakreslí, wordmark, prázdný noční pás, „Digitální spánkové centrum“ |
| 2 | 600 | 744 | 1 · Pacient přichází | karta → kiosk sestry → tablet ESS 8 otázek → výška/váha → Odeslat → split s lékařem, toast, ESS 14 |
| 3 | 1344 | 744 | 2 · Diagnostika | karta → Import dat → nox_S001_psg.json → tabulka „Hodnoty (lze opravit)“ → nesoulad → Potvrdit |
| 4 | 2088 | 600 | 3 · Zpráva | karta → S001 „Zpráva z titrace PSG“ → editor → Návrh AI (fialový) → Potvrdit návrh |
| 5 | 2688 | 456 | 4 · Nezávislost na NIS | karta → odeslání do NIS-A a NIS-B → dvě schránky |
| 6 | 3144 | 768 | 5 · Léčba doma | karta → S011 varování „3 noci“ + noční pás → telefon pacientky → zpráva sestře → odpověď |
| 7 | 3912 | 456 | 6 · Data pro výzkum | karta → kohorta těžká OSA → srovnání s VoZP → Podobní pacienti |
| 8 | 4368 | 384 | 7 · Bezpečně | karta → schéma, linky se kreslí, „síť nemocnice“ |
| 9 | 4752 | 348 | Závěr | noční pás se doplní na 30 → logo → URL a hackathon |

Kapitoly YouTube: 0:00 Úvod · 0:20 Pacient přichází · 0:44 Diagnostika · 1:09 Zpráva · 1:29 Nezávislost na NIS · 1:44 Léčba doma · 2:10 Výzkum · 2:25 Bezpečnost · 2:38 Závěr.

## 5. Zvuk

- Cold open bez hudby: dech a přístroj PAP, pero, klávesnice při přepisech.
- Hudba od titulu (f 360), nástup akordu na doby, kapitolní karty na první dobu taktu; konec: dozvuk, ticho pod logem.
- SFX: jemné kliknutí při kliku kurzoru, měkký whoosh na kapitolní kartě, klávesnice při psaní, jemný tón u toastu, jeden úder u loga (jediný „velký“ moment, R4).
- Dvě verze: s hudbou a bez (`--props=props-nobgm.json`).

## 6. Jak video znovu vyrobit

1. **Lokální stack** (stabilní data, žádné zápisy do produkce): `docker compose -f pi/deploy/docker-compose.yml up -d --build backend`
   (v `pi/deploy/.env` musí být `API_TOKEN` a pro natáčení `SNAPSHOT_TTL_S=600`, jinak lokální IRIS zahltí přestavba snímku dat),
   web s `web/.env.local` (`BACKEND_URL=http://127.0.0.1:8000`, `BACKEND_TOKEN` = `API_TOKEN`): `cd web && npm run build && npx next start -p 3000`.
2. **Natočení stavů:** `node prezentace/capture/capture.mjs [tablet,import,report,nis,home,phone,research]`, pak
   `node prezentace/capture/box2.mjs` (boxy zpráv ve schránkách NIS) a `python prezentace/video/scripts/crop_textures.py`
   (ořez obřích celostránkových snímků; bez něj render padá na paměti). Pozor: natáčení zakládá zprávy a dotazníky v datech.
3. **Zvuk:** `python prezentace/video/scripts/synth_audio.py`, pak WAV → MP3:
   `npx remotion ffmpeg -i public/audio/music.wav -b:a 192k public/audio/music.mp3` (totéž pro `breath`).
4. **Render** (v `prezentace/video`): `npx remotion render src/index.ts Cinematic ../out/clinicflow-cinematic.mp4`,
   bez hudby `--props=props-nobgm.json`, bez vypálených titulků `--props=props-nocaptions.json`,
   náhled `npx remotion still src/index.ts Thumbnail ../out/clinicflow-thumbnail.png`, titulky `node scripts/srt.mjs`.
5. **Kontrola:** `node scripts/stills.mjs <prefix> <snímky>` + `python scripts/sheet.py <prefix> <snímky>` (arch do `out/qa/`).
