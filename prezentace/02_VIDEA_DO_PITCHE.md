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
| 0,6–4,0 s | **Zrychlené vyplnění**: 10 otázek ESS, po každé klik na odpověď a „Dál →“ | `ess-answer-N` + „Dál →“, poté výška/váha | nahrávka běží normálně, Remotion ji **zrychlí 4–6×** (`playbackRate`), vpravo nahoře počítadlo „1/10 … 10/10“ |
| 4,0–5,0 s | Souhrn, kurzor na **Odeslat** | `tablet-submit` | zpomalení na 1×, zoom 150 % na tlačítko, klik |
| 5,0–5,6 s | „Děkujeme, máte hotovo“ | čekat na `tablet-done` | krátký záblesk, přechod: tablet odjede doleva, zprava najede monitor |
| 5,6–8,0 s | **Přehled** lékaře, v pravém horním rohu vyjede **notifikace** „Nový dotazník: Alena Hrubá · ESS 14“, karta „Nové dotazníky od pacientů“ má nový řádek | druhá stránka (kontext lékaře) otevřená na `/` | celý snímek → zoom 140 % na notifikaci a kartu |

Data: pacient s fiktivní identitou (demo token `demo` → S900, nebo předvyplněná S001). Skóre a BMI počítá aplikace.

Kontext lékaře: Playwright pustí dva `browserContext` (tablet 1180×820 pro iPad na šířku, lékař 1920×1080). Remotion je sestřihá za sebe, nahrávají se zvlášť.

## §2 Klipy funkcí

| Klip | Strana | Délka | Sidebar → stránka | Zoom D (klíčové prvky, selektory) | Výsledek E |
|---|---|---|---|---|---|
| **F1 Objednávky a pomůcky** | 6 | 12 s | „Pomůcky a ePoukazy“ `/pomucky` | výběr pacienta `aids-pick` → katalog `aids-catalog` (maska, hadice) → košík `aids-cart` → vystavit ePoukaz; pak krátce „Objednávky“ `/objednavky` | řádek v „Poslední objednávky pomůcek přes ePoukaz“ |
| **F2 Notifikační systém** | 7 | 12 s | zůstává na Přehledu | worklist „Varování k vyřízení“ (filtr `aria-label="Filtr závažnosti"`) → pacient S011 „3 noci bez přístroje“ → detail, karta kontaktu „SMS upozornění pacientovi“ | potvrzení odeslané SMS / upozornění, „Vyřízeno“ |
| **F3 Pacientský portál** | 8 | 12 s | (mimo sidebar) telefonní rámeček s `/pacient/demo-S011` | notifikace nahoře („Přístroj jste 3 noci nepoužil“) → `/hodnoty` (noční pás) → `/pomucky` (`aid-send`) | žádost o pomůcku odeslaná sestře |
| **F4 Zprávy pacientů** | 14 | 8 s | „Zprávy pacientů“ `/zpravy-pacientu` | vlákno `staff-threads` → odpověď `staff-reply` | odeslaná odpověď s označením ověřeného pacienta |
| **F5 Kalendář** | 15 | 8 s | „Kalendář“ `/kalendar` | „Vybrat pacienta k objednání“ → volný termín | termín v kalendáři |

F3 je výjimka ze vzoru (začíná v telefonu, ne na Přehledu): fáze A–C nahradí 1 s Přehledu s kartou pacienta a přechodem „do telefonu pacienta“.

## Výstupy

- `prezentace/out/intro.mp4`, `f1-objednavky.mp4` … `f5-kalendar.mp4`.
- Ke každému `*-poster.png` (poslední snímek) jako záloha do decku.
- Délky musí sedět na časování v [01_PITCH_STRUKTURA.md](01_PITCH_STRUKTURA.md). Při změně časování se v Remotion změní jen `durationInFrames`, nahrávka se neopakuje.

## Hotovo, když

- Playwright skript projde 3× za sebou bez zásahu (stejná data díky seedu / offline buildu).
- Zoom v Remotion míří přesně na prvek i po změně rozlišení (bounding box z `timeline.json`).
- Klip pustí deck automaticky na své straně a po skončení podrží poslední snímek.
