# 03 · Cinematic video pro YouTube (2:50)

> Stand-alone video: musí dávat smysl **bez řečníka** i člověku, který o hackathonu nic neví. Nahraje se na YouTube (neveřejné/veřejné rozhodne člověk), odkaz a QR jsou na straně 21 decku a v odevzdání.
> **Stav 29. 11.: vyrobeno.** Projekt `prezentace/video/` (spec a postup v [video/DESIGN.md](video/DESIGN.md), podklady k YouTube v [video/YOUTUBE.md](video/YOUTUBE.md)), render do `prezentace/out/`.
> Technika: stejné Playwright nahrávky jako klipy v [02](02_VIDEA_DO_PITCHE.md) + skill `video-shotcraft` (2.5D kamera, střih do rytmu, zvuk). Titulky CZ vypálené, EN jako `.srt` na YouTube.

## Hlavní myšlenka

**„Jeden datový tok.“** Video projde jeden den spánkového centra, od dotazníku v čekárně až po výzkumná data. Ukáže, že se nic nepřepisuje: každý údaj vznikne jednou a dál teče sám. Opakovaný vizuální motiv je **noční pás** (30 buněk): na začátku prázdný, v průběhu videa se plní a na konci je plný.

Pacienti jsou vymyšlení (S001 Alena Hrubá pro diagnostiku, S011 pro léčbu doma). Každá kapitola má pacienta podepsaného, aby se příběhy nemíchaly (docs/16 §3.4).

## Segmenty

| # | Čas | Kapitola | Obraz | Titulek / komentář (návrh) | Kamera a střih |
|---|---|---|---|---|---|
| 0 | 0:00–0:12 | **Cold open** | tma, zvuk dechu a přístroje PAP; papírový dotazník, propiska, vytištěný report, ruka přepisuje do počítače | „20 minut. Tolik dnes stojí administrativa jednoho pacienta spánkové ambulance.“ (zdroj: FN Brno) | makro záběry (statické fotky + 2.5D parallax), pomalé |
| 1 | 0:12–0:20 | **Titul** | logo ClinicFlow, pod ním se rozsvítí prázdný noční pás | „ClinicFlow · Digitální spánkové centrum“ | logo reveal, střih na úder |
| 2 | 0:20–0:45 | **1 · Pacient přichází** | sestra: Dotazník pro pacienta → „Předat tablet“ → tablet: ESS po jedné otázce, velká tlačítka → Odeslat → Přehled lékaře: nový dotazník, skóre a BMI | „Dotazník vyplní pacient sám na tabletu. Skóre spočítá aplikace. Lékař ho vidí hned.“ | split screen tablet / monitor, zrychlené vyplnění, zoom na skóre |
| 3 | 0:45–1:10 | **2 · Diagnostika** | Import dat → nahrát report z přístroje Nox → pacient přiřazen podle RČ → tabulka „Hodnoty (lze opravit)“ → upozornění „rozdíl k ověření“ → Potvrdit → **výsledkový list PSG ve formě FN Brno** | „Výsledky vyšetření se načtou ze souboru, ne přepisem. Co nesedí, systém ukáže. Rozhoduje lékař.“ | push-in na tabulku, zvýraznění řádku s upozorněním |
| 4 | 1:10–1:30 | **3 · Zpráva** | Tvorba dokumentu → šablona → kompletní tabulka výsledků ve zprávě → AI návrh textu (fialový rámeček) → lékař potvrdí → „Kopírovat do AMIS“ | „Zpráva podle šablony, s celou tabulkou. AI jen navrhne text, lékař potvrdí.“ | pomalý scroll zprávy, zoom na AI blok a potvrzení |
| 5 | 1:30–1:45 | **4 · Nezávislost na NIS** | Integrace NIS: stejná zpráva odeslaná do NIS-A (HL7 v2, dnešní AMIS) a NIS-B (FHIR, budoucí systém), dvě schránky vedle sebe | „Nemocnice mění systém? Vymění se jeden konektor. Data zůstávají v otevřeném standardu FHIR.“ | dvě schránky, synchronní příchod zprávy, střih na úder |
| 6 | 1:45–2:10 | **5 · Léčba doma** | Přehled: varování „3 noci bez přístroje“ (S011) → telefon pacienta: upozornění v aplikaci → pacient píše sestře a pošle fotku masky → sestra odpoví s PDF návodem, obojí ve složce pacienta → kalendář: kontrola → pomůcky a ePoukaz | „Přístroj za 35 až 100 tisíc nemá ležet ve skříni. Systém si všimne, pacient dostane upozornění, sestra domluví kontrolu.“ | přechody monitor ↔ telefon, noční pás pacienta se plní |
| 7 | 2:10–2:25 | **6 · Data pro výzkum** | Výzkum a kohorty: filtr kohorty, srovnání s populací VoZP; detail pacienta: Podobní pacienti (IRIS Vector Search) | „Stejná data, bez dalšího přepisu, slouží výzkumu.“ | graf se vykreslí, zoom na srovnání |
| 8 | 2:25–2:38 | **7 · Bezpečně** | schéma: tablet / web → server v nemocnici (InterSystems IRIS, FHIR R4) → konektory NIS; konkrétní hardware se nezmiňuje (rozhodnutí 29. 11.) | „Celé centrum běží v nemocnici. Data ji neopustí. Klinické výpočty dělá ověřený kód, ne AI.“ | jednoduché schéma v barvách aplikace |
| 9 | 2:38–2:50 | **Závěr** | plný noční pás → logo → URL a „Hack jak Brno 2026 · výzva Digitální spánkové centrum (FN Brno)“ | „ClinicFlow. Jeden datový tok pro spánkovou medicínu.“ | dojezd, ticho, logo |

Celkem **2:50**. Při nutnosti zkrátit na ~2:15 vypadnou kapitoly 6 a 7 (obsah jde do popisu na YouTube).

## Kapitolní karty

Mezi segmenty 2–8 vždy 1 s karta: tmavé pozadí `#111A2A`, číslo kapitoly a název písmem Atkinson (tučně, bílá), pod tím noční pás s počtem rozsvícených buněk podle postupu videa. Žádné gradienty, žádné glow.

## Zvuk

- Hudba: klidná, ambientní, bez autorských práv (licence uložená v `prezentace/video/public/audio/LICENSE.txt`), střihy na doby.
- Efekty: tiché kliknutí při kliku kurzoru, jemný „whoosh“ na kapitolní kartě, dech a přístroj PAP v cold openu.

## YouTube

- Název: „ClinicFlow: Digitální spánkové centrum (Hack jak Brno 2026)“.
- Popis: 3 věty co to je, odkaz na `/demo`, repo, kapitoly s časy (0:00 Úvod, 0:20 Pacient přichází, 0:45 Diagnostika, 1:10 Zpráva, 1:30 Nezávislost na NIS, 1:45 Léčba doma, 2:10 Výzkum, 2:25 Bezpečnost), poznámka „všechna data ve videu jsou vymyšlená“.
- Náhled (thumbnail): logo + noční pás + jedna věta „Bez přepisování.“

## Pravidla

- Jen vymyšlení pacienti
- Čísla jen se zdrojem (docs/12 §3).

## Hotovo, když

- Video 2:00–3:00, 1920×1080, titulky CZ čitelné na telefonu, EN `.srt`.
- Někdo mimo tým po zhlédnutí řekne, co ClinicFlow dělá, jednou větou.
- Nahráno na YouTube, odkaz v decku (strana 21) a v `docs/14_CHECKLIST.md`.
