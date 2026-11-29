# 02 · Videa do pitche: úvodní video a klipy funkcí

> Technika (Playwright → `timeline.json` → Remotion) je v [README.md](README.md#technika-videí). Tady je, **co se v každém videu děje snímek po snímku**.
> Všechny klipy: 1920×1080, 30 fps, bez zvuku, bez titulků (mluví řečník), světlý motiv, přihlášená **sestra/lékař** přes demo.

## Společný vzor klipu funkce („klik a zoom“)

Každý klip funkce má stejnou kostru, ať se porota naučí „číst“ obrazovku:

| Fáze | Čas | Co se děje | Kamera (Remotion) |
|---|---|---|---|
| A. Výchozí stav | 0,0–1,0 s | **Přehled** (`/`) celý, sidebar vlevo, KPI nahoře | celý snímek, lehký nájezd 100 → 102 % |
| B. Klik v sidebaru | 1,0–2,0 s | kurzor dojede na položku sidebaru, kroužek kliku | zoom 130 % na sidebar, položka zvýrazněná |
| C. Nová stránka | 2,0–3,0 s | stránka funkce se načte | zpět na celý snímek (orientace „kde jsem“) |
| D. Zoom na funkci | 3,0–N s | 1–3 akce na klíčovém prvku (klik, vyplnění, odeslání) | zoom 160–200 % na bounding box prvku, mezi akcemi plynulý přejezd |
| E. Výsledek | posledních 1,5 s | viditelný výsledek akce | podrží se, mírný odjezd na 120 % |

Pravidla: max 2 zoomy na klip, žádné rychlé švihy, žádné rozmazání pozadí (design je plochý). Kurzor je kreslený: šipka `#0E1A33`, klik je kroužek `#1E4BB8` s průhledností 30 %.

## §1 Úvodní video „Ode dnes“ (strana 4, 5–10 s, cíl 8 s)

**Příběh:** pacient na tabletu za pár vteřin vyplní dotazník spavosti → Odeslat → střih na lékařův Přehled → vyskočí notifikace „Pacient odeslal dotazník“.

| Čas | Obraz | Playwright akce | Kamera |
|---|---|---|---|
| 0,0–0,6 s | Tablet `/dotaznik` (demo token), otázka 1 ESS, velká tlačítka 0–3 | otevřít stránku | rámeček tabletu (iPad, kreslený v Remotion), 100 % |
| 0,6–4,0 s | **Zrychlené vyplnění**: 8 otázek ESS, po každé klik na odpověď a „Dál →“, potom krok výška a váha | `ess-answer-N` + „Dál →“, poté výška/váha | nahrávka běží normálně, Remotion ji **zrychlí 4–6×** (`playbackRate`), vpravo nahoře počítadlo „1/8 … 8/8“ a pak „Výška a váha“ |
| 4,0–5,0 s | Souhrn, kurzor na **Odeslat** | `tablet-submit` | zpomalení na 1×, zoom 150 % na tlačítko, klik |
| 5,0–5,6 s | „Děkujeme, máte hotovo“ | čekat na `tablet-done` | krátký záblesk, přechod: tablet odjede doleva, zprava najede monitor |
| 5,6–8,0 s | **Přehled** lékaře, v pravém horním rohu vyjede **notifikace** „Nový dotazník: Alena Hrubá · ESS 14“, karta „Nové dotazníky od pacientů“ má nový řádek | druhá stránka (kontext lékaře) otevřená na `/` | celý snímek → zoom 140 % na notifikaci a kartu |

Data: pacient s fiktivní identitou (demo token `demo` → S900, nebo předvyplněná S001). Skóre a BMI počítá aplikace.

Kontext lékaře: Playwright pustí dva `browserContext` (tablet 1180×820 pro iPad na šířku, lékař 1920×1080). Remotion je sestřihá za sebe, nahrávají se zvlášť.

## §2 Klipy funkcí (revize 29. 11.: akt 2 podle zadání FN Brno)

| Klip | Strana | Délka | Menu → stránka | Zoom D (klíčové prvky) | Výsledek E |
|---|---|---|---|---|---|
| **F1 Výsledky bez přepisu** | 6 | 12 s | „Import dat“ `/import` | typ Nox → nahrát `nox_S001_psg.json` → pacient S001 přiřazen podle RČ → žlutý řádek „TST nesedí se součtem stadií“ → Potvrdit; pak menu pacienta „Vyšetření“ → Výsledkový list | výsledkový list PSG ve formě FN Brno (architektura spánku, respirační události, saturace), zoom na tabulku |
| **F2 Zpráva a dva NIS** | 7 | 12 s | „Tvorba dokumentu“ → S001 | předvolba „Výsledky diagnostiky“ (tabulky se vloží samy) → Náhled a uložení; pak „Integrace NIS“ `/integrace` → odeslat do NIS-A a NIS-B | dvě schránky vedle sebe: HL7 v2 zpráva a FHIR zpráva se stejným obsahem |
| **F3 Léčba doma** | 8 | 12 s | zůstává na Přehledu | worklist „Varování k vyřízení“ → S011 „3 noci bez přístroje“ → střih do rámečku telefonu `/pacient/demo-S011`: upozornění nahoře → Moje hodnoty (noční pás) | upozornění v telefonu a noční pás s prázdnými nocemi |
| **F4 Zprávy s pacientem** | 14 | 8 s | telefon `/pacient/demo-S011/zpravy` → monitor „Zprávy pacientů“ | pacient: nová zpráva + „Přidat fotku nebo soubor“ (`msg-photo`) → sestra: konverzace (`staff-threads`), odpověď + „Přiložit soubor“ (`staff-attach`, PDF návod) | ve vlákně fotka od pacienta a PDF od ambulance |
| **F5 Kalendář** | 15 | 8 s | „Kalendář“ `/kalendar` | „Nová objednávka“ → pacient → volný termín | termín v kalendáři |
| **F6 Montáž „Tím to nekončí“** | 17 | 6 s | po 2 s: „Pomůcky a ePoukazy“ `/pomucky`, menu pacienta „Složka“ `/pacienti/S001/slozka`, „Výzkum a kohorty“ `/vyzkum` | bez zoomu, jen přejezd, přes ni schéma modulů (dělá deck) | poslední snímek: graf kohorty |

F3 a F4 kombinují monitor a telefon: telefon je kreslený rámeček v Remotion, nahrává se zvlášť (390×844, `deviceScaleFactor: 3`).

Pozor na data: F1 zapisuje import do FHIR (S001), F4 přidává zprávy. Nahrávat proti lokálnímu backendu nebo na Pi se zapnutým `FREEZE` a po natáčení data nemazat (demo je počítá jako běžný provoz). Natáčet až z nasazené verze webu (menu pacienta, složka, výsledkový list a přílohy v chatu jsou na `main`, Vercel je musí nasadit).

## §3 Video na iPad u stolu (Dotazník spavosti → velké Odeslat)

**Účel:** iPad 11 leží na stole u řečníka, porota sedí asi 2 m daleko. Na tabletu se sám vyplní dotazník a zůstane velké tlačítko **Odeslat**, na které řečník klepne (pak deck přepne na přehled lékaře).

**Proč se nefotí aplikace:** text na skutečné obrazovce tabletu má asi 4 mm, na 2 m to porota nepřečte. Obrazovky se proto kreslí přímo v Remotion (kompozice `IpadForm`, `prezentace/video/src/Ipad.tsx`) ve vzhledu tabletu (Atkinson Hyperlegible, barvy aplikace, dlaždice odpovědí 0–3, texty otázek z `web/src/lib/ess.ts`), jen s obřím písmem (výška velkých písmen na displeji 264 ppi): nadpis formuláře 1,4 cm na úvodu a 0,8 cm v hlavičce, otázky 0,9 cm, čísla odpovědí 2 cm, „Odeslat“ 2,8 cm.

| Čas | Obraz |
|---|---|
| 0,0–2,5 s | **Dotazník spavosti** uprostřed (logo, „8 otázek · asi 1 minuta“), klepnutí na Začít. První snímek videa je tato obrazovka, takže ji iPad ukazuje i před spuštěním |
| 2,5–12,1 s | nadpis odjede do hlavičky a zůstane tam po celé video; vpravo „Otázka 1/8“, pod ním pruh z 8 dílků. 8 otázek ESS (první dvě pomaleji), klepnutí prstem (kroužek) a modře vybraná odpověď, ESS 14 jako v ostatních videích |
| 12,1–14,9 s | **Výška a váha**: 168 cm, 85 kg se píše po číslicích, objeví se **BMI 30,1** (stejný výpočet jako `bmi()` ve webu) |
| 15,0 s → | **velké Odeslat** přes šířku obrazovky, nad ním „✓ Vyplněno: 8 otázek · 168 cm · 85 kg“, pod ním „Odpovědi hned uvidí lékař“; od tlačítka každé 2 s odbíhá modrý obrys („klepni sem“) až do konce souboru (5 min) |

Formát: 2360×1640 (nativní rozlišení iPadu 11 na šířku, bez černých pruhů), 60 fps, H.264, bez zvuku.
Render: `cd prezentace/video && bash scripts/ipad.sh [minuty]` (asi 2 min) → `prezentace/out/ipad/`. Hotové soubory jsou v `prezentace/deck/media/ipad/`: `clinicflow-ipad-dotaznik.mp4` (5:00, 25 MB) a poster `clinicflow-ipad-dotaznik-poster.png` (záloha: fotka „Odeslat“, kdyby video nešlo pustit).

**Na iPadu:** soubor přes AirDrop nebo z Files uložit do Fotek, pustit na celou obrazovku a jedním klepnutím schovat ovládání. Zapnout režim Nerušit a jas na maximum. Když je potřeba, aby klepnutí nic nevypnulo, zapnout Řízený přístup (Zpřístupnění → Řízený přístup) a zakázat v něm dotyky.

## Výstupy

> **Stav 29. 11.:** úvodní video a 8 klipů podle skutečných slidů decku jsou hotové v `prezentace/deck/media/` (kompozice `DeckIntro` a `Deck-*` v `prezentace/video`, postup v [deck/README.md](deck/README.md)). Klipy F1–F5 výše odpovídají slidům Výsledky, 1 zpráva 2 systémy, Upozornění + Aplikace pacienta, Zprávy a Kalendář; navíc Pomůcky a Složka. Montáž F6 nahrazuje schéma modulů přímo v decku.

- `prezentace/out/intro.mp4`, `f1-vysledky.mp4`, `f2-zprava-nis.mp4`, `f3-lecba-doma.mp4`, `f4-zpravy.mp4`, `f5-kalendar.mp4`, `f6-montaz.mp4`.
- Ke každému `*-poster.png` (poslední snímek) jako záloha do decku.
- Délky musí sedět na časování v [01_PITCH_STRUKTURA.md](01_PITCH_STRUKTURA.md). Při změně časování se v Remotion změní jen `durationInFrames`, nahrávka se neopakuje.

## Hotovo, když

- Playwright skript projde 3× za sebou bez zásahu (stejná data díky seedu / offline buildu).
- Zoom v Remotion míří přesně na prvek i po změně rozlišení (bounding box z `timeline.json`).
- Klip pustí deck automaticky na své straně a po skončení podrží poslední snímek.
