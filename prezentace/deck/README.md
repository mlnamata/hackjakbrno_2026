# Deck ClinicFlow

- **Spuštění:** otevřete `index.html` v prohlížeči (Chrome). → / mezerník / klik = další, ← = zpět, **F** = celá obrazovka, **N** = poznámky řečníka.
- **Videa** běží samy na svém slidu (`media/intro.mp4`, 8 s, bez zvuku). Úvodní video je kompozice `DeckIntro` v `prezentace/video` (stejný styl jako cinematic video): `node prezentace/capture/capture.mjs intro`, pak v `prezentace/video` `npx remotion render src/index.ts DeckIntro ../deck/media/intro.mp4 --muted --crf=16` a poster `npx remotion still src/index.ts DeckIntro ../deck/media/intro-poster.png --frame=239`. Starý sestřih `capture/build-intro.sh` už se nepoužívá.
- **Obrazovky** v `img/` jsou z naší aplikace (`prezentace/capture/screens.cjs`), jen vymyšlení pacienti.
- **PDF** `ClinicFlow-deck.pdf`: místo videa poslední snímek (záloha, když nejde HTML).
- Písmo Atkinson Hyperlegible Next (`fonts/`, licence SIL OFL 1.1), barvy a styl z `web/src/app/globals.css`.
- Doplní tým: slidy „Řeším svoje problémy“, „2 roky s diabetem“, „Náš tým“, QR na YouTube video (oranžové čárkované rámečky).
