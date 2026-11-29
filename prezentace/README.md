# Prezentace ClinicFlow (pitch 3 min + videa)

> Stav 29. 11. 2026: **plán**. Nic z toho ještě není vytvořené. Než začneme stavět, schvaluje člověk tyto soubory.
> Pitch a prezentaci odblokoval majitel projektu 29. 11. (dřív zákaz #79).

## Co vznikne

| # | Výstup | Délka | Kde se použije | Plán |
|---|---|---|---|---|
| 1 | **Deck** (21 stran) | 3:00 celkem | pódium, porota | [01_PITCH_STRUKTURA.md](01_PITCH_STRUKTURA.md) |
| 2 | **Úvodní video „Ode dnes“** (dotazník → Odeslat → Přehled → notifikace) | 5–10 s | strana 4 | [02_VIDEA_DO_PITCHE.md](02_VIDEA_DO_PITCHE.md) §1 |
| 3 | **Klipy funkcí** (Přehled → klik v sidebaru → zoom na funkci) | 8–12 s každý | strany 6, 7, 8, 14, 15 | [02_VIDEA_DO_PITCHE.md](02_VIDEA_DO_PITCHE.md) §2 |
| 4 | **Cinematic video** pro YouTube (stand-alone vysvětlení aplikace) | 2:00–3:00 | YouTube, porotci, odkaz v odevzdání | [03_VIDEO_CINEMATIC.md](03_VIDEO_CINEMATIC.md) |
| 5 | **Video na iPad u stolu** (Dotazník spavosti se vyplní → velké Odeslat, obří písmo pro porotu na 2 m) | 18 s + podržení do 5 min | iPad 11 na stole řečníka | [02_VIDEA_DO_PITCHE.md](02_VIDEA_DO_PITCHE.md) §3 |

Technika (Playwright nahrávání, Remotion střih, branding, adresáře) je níže v tomto souboru.

## Struktura složky (cílová)

```
prezentace/
  README.md                 tento plán + technika
  01_PITCH_STRUKTURA.md     21 stran, časování, mluvený text
  02_VIDEA_DO_PITCHE.md     úvodní video + klipy funkcí
  03_VIDEO_CINEMATIC.md     scénář YouTube videa
  deck/                     deck (HTML, export PDF/PPTX)
  capture/                  Playwright skripty: nahrají obrazovku + timeline.json
  video/                    Remotion projekt (kompozice Intro, FeatureClip, Cinematic)
  out/                      vyrenderovaná MP4 (do gitu ne, > 50 MB odkazem)
```

## Branding (z aplikace, ať deck i videa vypadají stejně)

Zdroj: `web/src/app/globals.css` (platí revize 28. 11.), `docs/24_DESIGN.md` §7, `ClinicFlow-brand-assets/`.

| Prvek | Hodnota |
|---|---|
| Písmo | **Atkinson Hyperlegible Next** (text, tučné pro wordmark), Atkinson Hyperlegible Mono (čísla, kódy) |
| Primární | klinická modrá `#1E4BB8`, jemná `#E8EEF9` |
| Inkoust | `#0E1A33` (text), tlumený `#5B6782`, linky `#DDE3EC` |
| Plochy | bílá `#FFFFFF`, surface `#F4F6F9`; tmavá varianta pozadí `#111A2A`, primární `#7EA2FF` |
| Stav | OK `#15703F`, pozor `#9A5300`, špatně `#B42318` |
| AI | fialová `#6B3FC4` s čárkovaným okrajem (jen tam, kde ukazujeme AI návrh) |
| Tvar | rádius 10 px karty, 8 px ovládací prvky, **bez stínů, bez gradientů, bez glow** |
| Podpis | „noční pás“ 30 buněk (plná noc `#1E4BB8`, krátká `#A7B9DF`, žádná `#E9EDF3`), opakovaný motiv mezi scénami |
| Logo | `ClinicFlow-brand-assets/svg/logo-horizontal-light.svg` / `-dark.svg`, symbol `icon-symbol-only-blue.svg` / `-white.svg` (měsíc nad vlnou dechu) |
| Tón | česky, krátké aktivní věty, „systém připraví, lékař potvrdí“, nikdy „AI diagnostikuje“ |

Deck: světlé strany jako aplikace, „dramatické“ strany (Dnes, Procitnutí, Je čas na změnu) tmavé `#111A2A` s logem `-dark`.

## Technika videí

**Postup: Playwright nahraje skutečnou aplikaci → Remotion udělá kameru, kurzor, popisky a střih.**

1. **Data a prostředí.** Nahráváme lokálně proti offline buildu (`cd web && npm run build:offline && npx next start -p 3000`), nebo proti produkci `https://somnoflow.reachout.cz` s přihlášením přes rychlé tlačítko na `/prihlaseni`. Offline build je stabilní a bez sítě, ale zápisy (odeslání dotazníku) jen simuluje. Pro úvodní video proto potřebujeme běžící backend (lokálně nebo Pi s `FREEZE`).
2. **Playwright (`prezentace/capture/`).** Chromium 1920×1080, `deviceScaleFactor: 2` (ostrý zoom), `recordVideo`, světlý motiv, skrytý scrollbar. Každý skript kromě videa zapíše `timeline.json`: čas každého kroku a **bounding box** prvku, na který se kliká nebo zoomuje (`locator.boundingBox()`). Selektory bereme ze stávajících `data-testid` a textů (viz 02).
3. **Remotion (`prezentace/video/`).** Kompozice čte `timeline.json` a video:
   - kamera: plynulý `scale` + `translate` na bounding box (spring, ~0,6 s), návrat na celý Přehled;
   - kurzor kreslí Remotion podle souřadnic z timeline (headless prohlížeč kurzor nenahraje), při kliku kroužek `#1E4BB8`;
   - popisky (lower third) písmem Atkinson, barvy z tabulky výše;
   - export MP4 H.264 1920×1080 30 fps; pro deck i varianta bez popisků (mluví člověk).
4. **Cinematic** stejnou cestou + skill `video-shotcraft` (2.5D pohyby kamery, střih do rytmu, zvuk), viz 03.

Proč takhle: zoom míří na skutečné souřadnice prvků, takže při změně UI stačí znovu pustit Playwright a Remotion se přizpůsobí sám. Nic se neretušuje ručně.

## Pravidla obsahu

- Jen vymyšlení pacienti ze seed dat (S001 Alena Hrubá, S011…), žádná skutečná data. RČ v demu mají neplatnou kontrolní číslici. .
- Čísla jen se zdrojem z `docs/12_PITCH_A_DEMO.md` §3 (konzultace FN Brno, data VoZP).

## Otevřené otázky (rozhoduje člověk)

1. ~~Notifikace o odeslaném dotazníku v aplikaci neexistuje.~~ **Hotovo:** kdekoli v aplikaci personálu vyskočí vpravo dole toast „Pacient odeslal dotazník“ se jménem a ESS, klik otevře kartu pacienta (`web/src/components/submission-toast.tsx`). Do videa jde natočit přímo z aplikace.
2. **Název týmu na straně 3:** „Korex“
3. **Strany 12–16 a 19 (příběh s diabetem 1. typu, WhatsApp, tým a jeho onemocnění):** jde o osobní příběh někoho z týmu? Text musí dodat člověk. Agent ho nevymýšlí.
4. **Cinematic video:**  titulky CZ  a hudba bez autorských práv.
5. Deck v PPTX?
