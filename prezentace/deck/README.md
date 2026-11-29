# Deck ClinicFlow

- **Spuštění:** otevřete `index.html` v prohlížeči (Chrome). → / mezerník / klik = další, ← = zpět, **F** = celá obrazovka, **N** = poznámky řečníka.
- **Videa** běží samy na svém slidu (`media/intro.mp4`, 8 s, bez zvuku). Úvodní video je kompozice `DeckIntro` v `prezentace/video` (stejný styl jako cinematic video): `node prezentace/capture/capture.mjs intro`, pak v `prezentace/video` `npx remotion render src/index.ts DeckIntro ../deck/media/intro.mp4 --muted --crf=16` a poster `npx remotion still src/index.ts DeckIntro ../deck/media/intro-poster.png --frame=239`. Starý sestřih `capture/build-intro.sh` už se nepoužívá.
- **Klipy funkcí** v `media/clips/` (7–10 s, 1120×940 = pravá plocha slidu, bez zvuku): pomůcky, upozornění, aplikace pacienta, výsledky bez přepisu, 1 zpráva 2 systémy, složka, zprávy, kalendář. Stejný vizuál jako cinematic video (zařízení v rámu, kamera, kurzor, rohové závorky). Stavy natáčí `node prezentace/capture/capture.mjs dpomucky,dworklist,dvysledky,dslozka,dzpravy,dkalendar` (+ kapitoly videa), render v `prezentace/video`: `npx remotion render src/index.ts Deck-<klip> ../deck/media/clips/<klip>.mp4 --muted --crf=18`, poster `npx remotion still … --frame=<poslední>`.
- **Kontrola a PDF:** `node prezentace/capture/deck-check.mjs` (snímky slidů s klipy), `node prezentace/capture/deck-check.mjs pdf` (PDF, místo videí postery).
- **Obrazovky** v `img/` jsou z naší aplikace (`prezentace/capture/screens.cjs`), jen vymyšlení pacienti; po nahrazení klipy jsou záloha.
- **PDF** `ClinicFlow-deck.pdf`: místo každého videa jeho poslední snímek (záloha, když nejde HTML).
- **Design** (revize 29. 11.) stejný jako cinematic video (`prezentace/video/DESIGN.md` §2): tmavá plocha `#111A2A` pro výroky a čísla (jako kapitolní karty), modrošedá scéna `#E8EEF9` pro aplikaci (stejné pozadí jako klipy, klip je „okno“ do ní), Atkinson Hyperlegible Next 700 + Mono pro popisky a zdroje, noční pás 30 nocí jako průběh prezentace dole, tmavé karty jako schéma Bezpečně ve videu. Bez stínů, gradientů, glow a bez různobarevných ploch.
- Písmo Atkinson Hyperlegible Next a Mono (`fonts/`, licence SIL OFL 1.1), barvy z `web/src/app/globals.css`.
- Doplní tým: slidy „Řeším svoje problémy“, „2 roky s diabetem“, „Náš tým“, QR na YouTube video (oranžové čárkované rámečky).

## Světlá verze (`svetla.html`)

Stejný obsah, pořadí a poznámky jako `index.html`, ve světlých barvách aplikace (bílá, `#F4F6F9`, `#E8EEF9`, primární `#1E4BB8`)
a s grafikou značky: EKG vlna, hvězdy, noční pás 30 nocí jako průběh, klipy v okně aplikace, AI karty fialově čárkovaně.
Otevřít v Chrome: `prezentace/deck/svetla.html` (→ další, ← zpět, F celá obrazovka, N poznámky).
PDF záloha bez videí (místo klipů jejich náhled): `ClinicFlow-deck-svetla.pdf`.

## PowerPoint (`ClinicFlow-prezentace.pptx`)

Stejný obsah jako `svetla.html`, 37 slidů, nativní text v motivu ClinicFlow (barvy a písmo se mění na jednom místě: Návrh → Varianty).
Videa jsou vložená a spouští se sama; počítadlo pacientů je 5 slidů s přechodem **Morph** (nápis oboru projede přes slide).
Písmo Atkinson Hyperlegible Next + Mono musí být na počítači nainstalované (OFL, Google Fonts), jinak PowerPoint dosadí náhradní.
Sestavení: `node prezentace/capture/build-pptx.cjs <node_modules s pptxgenjs a sharp>` a pak `python3 prezentace/capture/pptx-post.py prezentace/deck/ClinicFlow-prezentace.pptx`.

## Intro ve dvou dílech (slidy 4 a 5)

`media/intro.mp4` (kompozice `DeckIntro`) končí na přehledu lékaře bez notifikace. `media/intro2.mp4` (`DeckIntro2`) začíná přesně tímto snímkem
(jedna scéna v `prezentace/video/src/Intro.tsx`, rozdělená na dvě videa), pak vyjede notifikace, klik na pacientku a karta Dotazníky.
Společný snímek: `media/intro-dashboard.png` (= poster intra). Natočení: `node prezentace/capture/capture.mjs intro` (lokální stack nebo produkce).
