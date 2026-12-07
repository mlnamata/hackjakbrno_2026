# 24 Design ClinicFlow: zdůvodnění a pravidla

> Vlastník: Claude-3 (design celého produktu od 28. 11.). Navazuje na rozhodnutí v [04 §6.1](04_ARCHITEKTURA.md) a nahrazuje dočasný „styl Vercelu“ (černá + Geist).
> Kód: tokeny v `web/src/app/globals.css`, komponenty v `web/src/components/ui.tsx`.

## 1. Pro koho a k čemu

| Kdo | Kde | Co potřebuje během pár vteřin |
|---|---|---|
| Lékař spánkové ambulance (často 50–65 let) | PC v ambulanci, iPad na vizitě | Koho dnes řešit a proč. Stav pacienta: tíže OSA, jestli léčba funguje, jestli přístroj používá. |
| Sestra | iPad, PC | Předat tablet nebo QR, nahrát export, přijmout pacienta z NIS. |
| Pacient (průměr 60 let, horší zrak, ne vždy zvyklý na technologie) | iPad v čekárně, vlastní telefon | Odpovědět na 8 otázek, vidět, jak se mu daří s přístrojem. |
| Porota | projektor, telefon | Pochopit tok dat za 4 minuty. |

Hlavní úkol rozhraní je **třídit pozornost**: z 60 otevřených varování ukázat ta, která dnes rozhodují o léčbě, a zbytek nechat stranou, ale dohledatelný.

## 2. Co bylo špatně (audit 28. 11., screenshoty 1366 px)

1. **Přehled byl 6 600 px dlouhý.** 60 varování jako karty ve třech sloupcích. Stejně velká karta pro „nepoužívá přístroj 3 noci“ a pro „nárok na nové filtry“. Lékař musel scrollovat přes 25 administrativních karet.
2. **Dva barevné systémy se slévaly.** Těžká OSA i nedostatečná adherence byly červené, střední OSA i riziko adherence oranžové. Řádek „těžká OSA · adherence dobrá“ tak působil poplašně, i když léčba funguje. Tíže je *fakt o nemoci*, adherence je *výzva k akci*. Nesmí mluvit stejnou barvou.
3. **Obecná šablona místo identity.** Černá primární barva a Geist jsou výchozí vzhled tisíců aplikací a odporovaly rozhodnutí týmu (tmavě modrá, klidný klinický styl, velké písmo).
4. **Malé písmo pro starší uživatele.** Základ 16 px a šedý text #666 na #fafafa.
5. **Natvrdo zapsané barvy** v 7 souborech (pacientská aplikace měla vlastní tyrkysovou, grafy vlastní zelenou), tmavý režim je nepřebarvil.
6. **Interní kódy v UI:** časová osa ukazovala „Varování: non_use“.
7. **Stejný rámeček na všem.** Každá sekce byla bílá karta se stejným rádiusem, hierarchie se ztrácela.

## 3. Rozhodnutí

### 3.1 Písmo: Atkinson Hyperlegible Next

Navrhl ho Braille Institute pro čtenáře se slabším zrakem: rozlišuje znaky, které se pletou (`I l 1`, `0 O`, `rn m`), má velkou výšku malých písmen a otevřené tvary. V ClinicFlow se pořád čtou pseudonymy (`S011` vs. `S01l`), desetinná čísla (`1,7 /h`) a jednotky. U lidí kolem 60 let je čitelnost klinická bezpečnost, ne estetika. Jedna rodina pro všechno, k tomu stejnojmenná Mono jen pro text, který se opravdu kopíruje do AMIS (pevná šířka sloupců).

- základ 17 px na PC, 18 px na dotykových zařízeních (velká výška písmen Atkinson odpovídá zhruba 18–19 px jiných písem, viz 04 §6.1)
- čísla vždy `tabular-nums`, aby sloupce hodnot lícovaly
- nadpisy jen dvě úrovně velikosti na stránce, žádné verzálky

### 3.2 Barvy

Základ je „noční modř“: barva tmy v ložnici, ne poplachu. Bílé plochy na chladně šedém podkladu, aby karty vystoupily bez stínů.

| Token | Světlý | Tmavý | Použití |
|---|---|---|---|
| `canvas` | `#F2F4F8` | `#0A101C` | podklad aplikace |
| `surface` | `#FFFFFF` | `#111A2A` | plochy s obsahem |
| `ink` | `#101A2C` | `#E8EDF5` | text |
| `muted` | `#56617A` (6,2 : 1) | `#9DA9BC` | vedlejší text |
| `line` | `#DCE2EB` | `#243149` | linky, rámečky |
| `primary` | `#1D3A6B` | `#9DBBF2` | hlavní akce, aktivní menu, odkazy |
| `primary-soft` | `#E6ECF6` | `#16233A` | vybrané, hover |

**Tři oddělené významové systémy (barvu vždy určuje kód z dat):**

1. **Stav = semafor, jen pro to, co vyžaduje akci:** adherence a závažnost varování. Dobrá `#15703F`, riziko `#9A5300`, nedostatečná/vysoká `#B42318`, každá s jemným podkladem. Zelená se používá střídmě: dobrý stav nemá křičet.
2. **Tíže OSA = intenzita, ne poplach:** ukazatel se třemi dílky (▮▯▯ lehká, ▮▮▯ střední, ▮▮▮ těžká) v barvě inkoustu. Tíže se čte tvarem a textem, takže ji pochopí i barvoslepý a nesplete si ji s adherencí. Červená zůstává vyhrazená pro to, co má lékař udělat.
3. **AI = fialová s přerušovaným okrajem** (`#6B3FC4`). Přerušovaná čára znamená „návrh, zatím nepotvrzeno“; po potvrzení lékařem čára zmizí. Fialová se nikde jinde nepoužívá.

Kontrast textu je všude ≥ 4,5 : 1 (WCAG AA), u stavových textů na podkladu ≥ 5 : 1.

### 3.3 Rozvržení

```
┌──────────┬──────────────────────────────────────────────┐
│ ☾ Somno  │ Přehled                         27. 11. 2026 │
│          │ ┌──────────────────────────────────────────┐ │
│ Přehled  │ │ 23 vysoká │ 9 střední │ 54 na PAP │ ESS  │ │  ← jeden pás čísel, ne 6 karet
│ Pacienti │ └──────────────────────────────────────────┘ │
│ Dotazník │ K vyřízení dnes                    [filtry]  │
│ Import   │ ┌──────────────────────────────────────────┐ │
│ ──────── │ │ ● S011 · žena · 58  Nepoužívá přístroj   │ │  ← kompaktní řádky,
│ Integrace│ │   3 noci po sobě < 4 h     Otevřít  Vyř. │ │    seřazené podle závažnosti
│ Výzkum   │ │ ● S012 …                                 │ │
│ Nastavení│ └──────────────────────────────────────────┘ │
│          │ ▸ Administrativa (25): nároky, kontroly      │  ← sbalené
└──────────┴──────────────────────────────────────────────┘
```

- **Menu ve dvou skupinách:** každodenní práce (Přehled, Pacienti, Dotazník, Import) a systém (Integrace, Výzkum, Nastavení). Ikona + text, aktivní položka modrým podkladem.
- **Worklist jako seznam, ne mřížka karet.** Jeden řádek = jedno varování, seřazené vysoká → nízká. Nízká varování (nároky na komponenty, blížící se kontroly) jsou administrativa, ne klinika: sbalená pod jedním řádkem.
- **Čísla v jednom pásu** místo šesti karet: lékař přečte stav centra jedním pohledem zleva doprava.
- **Karty jen tam, kde oddělují celek** (graf, tabulka, formulář). Rádius 12 px pro plochy, 8 px pro ovládací prvky, 999 px jen pro štítky.
- Zarovnání doleva, čísla doprava ve sloupcích. Text do 75 znaků na řádek.

### 3.4 Jediný výrazný prvek: noční pás

Identitu ClinicFlow nedělá logo, ale **data noci**: pás 30 políček (jedno = jedna noc s přístrojem) v hlavičce pacienta. Plné políčko = ≥ 4 h, světlé = méně, prázdné = nepoužito. Lékař vidí adherenci i její průběh (zhoršuje se poslední týden?) dřív, než přečte číslo. Stejný motiv má pacientská aplikace a může ho převzít pitch.

### 3.5 Pohyb

Jen jako odpověď na akci (otevření, potvrzení, posun otázky na tabletu). Žádné animace při načtení. `prefers-reduced-motion` vypíná vše.

### 3.6 Texty

Čeština, věty, aktivní slovesa („Odeslat do NIS“, ne „Submit“). Chyba říká, co se stalo a co dělat. Prázdný stav je výzva („Nic k vyřízení“). Žádné interní kódy (`non_use`) v UI. Pseudonym vždy ve tvaru `S001 · žena · 72 let`.

## 4. Pacientské obrazovky (tablet, aplikace)

Stejné tokeny, ale vždy světlé (čekárna, různé osvětlení), písmo 20–30 px, dotykové plochy ≥ 64 px, jedna otázka na obrazovku. Primární tlačítko je noční modř, ne černá: působí klidněji a je to stejná značka jako u personálu.

## 5. Kontrola kvality

- `web/src/components/ui.tsx` je jediné místo pro odznaky, tlačítka a karty. Nové barvy jen jako token v `globals.css`.
- `grep -rn "#[0-9a-fA-F]\{6\}" web/src --include=*.tsx` má vracet jen barvy pro QR kód a grafy (SVG potřebuje hodnotu, bere ji z `chartColors`).
- Screenshoty 1366 px, iPad 820/1180 px, telefon 390 px, světlý i tmavý režim.

## 6. Revize 28. 11. odpoledne: světlý „produktový“ styl

Zadání od týmu: aplikace má působit **profesionálněji, jako hotový software**. Předloha byla tmavá dashboardová šablona (modré přechody, karty s ikonami, kruhové ukazatele), ale **ve světlých barvách**. Šablonu nekopírujeme (žádné její ilustrace ani rozložení), přebíráme jazyk:

| Prvek | Proč |
|---|---|
| Modrá `#2D5BFF` (5,2 : 1 s bílou) místo tmavé noční modři | živější, „produktová“, pořád klidná a klinická; kontrast AA zůstává |
| Podklad `#EEF2FA` s jemným modrým světlem v rozích, bílé karty s rádiusem 20 px a měkkým stínem | karty se oddělí bez tvrdých linek, plocha nepůsobí sterilně |
| Ikony v dlaždicích (plná modrá dlaždice = aktivní / důležité, světlá = ostatní) | rychlejší orientace v menu a v kartách, hlavně na iPadu |
| KPI karty s ikonou vpravo | čísla jdou číst zleva, ikona říká „o čem“ bez čtení popisu |
| Půlkruhový ukazatel adherence, prstenec „na PAP“ | podíl se čte tvarem rychleji než číslem |
| Hladké křivky s přechodovou výplní, zaoblené sloupce | průběh v čase je čitelnější a vypadá jako moderní software |

Co zůstává z §3: písmo Atkinson Hyperlegible, tři oddělené významové systémy (tíže OSA je ukazatel v modrých odstínech, adherence semafor, AI fialová s přerušovaným okrajem; **fialová se proto nepoužívá v přechodech značky**), noční pás, pravidla textů a kontrastu. Tmavý režim funguje dál se stejnými tokeny.

**Rozhodnutí týmu (28. 11. večer):** Přehled je bez úvodní hero karty a bez dlaždice „Ušetřená administrativa“. Začíná rovnou KPI kartami a ukazateli, takže první obrazovka je kratší a věcnější. Výrazné přechodové pozadí zůstává.

## 7. Revize 28. 11. večer: „méně AI“

Zpětná vazba týmu: design působí jako vygenerovaná šablona. Odstranili jsme prvky, které se objevují v generovaných dashboardech bez ohledu na obor, a nahradili je tím, co používá skutečný klinický software:

| Pryč | Místo toho | Proč |
|---|---|---|
| barevné mlhy a oblouky v pozadí | plochý podklad `#F4F6F9` | pozadí nemá soutěžit s daty |
| svítící přechodové dlaždice s ikonou na každé KPI kartě | KPI karta jen s popisem, číslem a změnou | ikona u čísla nic nesděluje, jen opakuje popis |
| karty s rádiusem 20 px a modrým stínem | tenký rámeček, rádius 10 px, bez stínu | hierarchii dělá obsah a mezery, ne efekty |
| neonová modrá `#2D5BFF`, záře pod tlačítky | klinická modrá `#1E4BB8` (7,6 : 1), tlačítka bez stínu | klidnější a čitelnější, víc „nemocniční systém“ |
| půlkruh a prstenec s přechodem | pruhový graf adherence s počty a procenty | stejná informace, čte se rychleji a přesněji |
| plovoucí panel menu s dlaždicemi, nadpis „Klinika“ nad nadpisem | menu přes celou výšku, prosté ikony, aktivní položka svislou linkou | běžný vzor pracovních aplikací, nic navíc |
| přechodové výplně grafů | plné barvy | data bez dekorace |

Zůstává: písmo Atkinson Hyperlegible, noční pás, oddělené významové systémy (tíže / adherence / AI), tmavý režim, rozložení pro iPad.

## 8. Přihlášení a režim tablet (rozhodnutí majitele 28. 11., issue #63)

**Přihlášení:** jen přihlašovací jméno a heslo. Role (lékař / sestra) se nevybírá, určí ji účet (`web/src/lib/auth.ts`, `STAFF_USERS`; výchozí účty `lekar` a `sestra`). Pro předvedení jsou nahoře tlačítka Lékař, Sestra a Pacient bez hesla (docs/27), porota s omezenými právy vstupuje přes `/demo`.

**Režim tablet se zapíná na přihlašovací stránce, bez hesla** (opakovaný požadavek majitele projektu 28. 11.; volbu dvakrát omylem odstranil jiný agent, proto ji hlídá E2E `22-tablet-prihlaseni`). Další cesty zůstávají:

| Kdo | Postup na tabletu |
|---|---|
| kdokoli přihlášený (doporučeno) | **Menu profilu (dole v sidebaru) → Toto zařízení je tablet** → název → **Spustit tablet** |
| lékař | **Nastavení → Tento tablet** → název → **Přepnout do režimu tablet** |
| sestra, porota (nemají Nastavení) | **Dotazník pro pacienta** → **Nastavit toto zařízení jako tablet** (stránka nastavení tabletu `/tablet`) → název → **Spustit režim tablet** |

Tablet se zaregistruje pod názvem (stejný název = stejný tablet) a čeká. Personál z jiného zařízení na stránce Dotazník pro pacienta vybere pacienta a klikne **Otevřít na tomto tabletu**. Režim tablet se ukončí na tabletu tlačítkem „Pro personál“ a heslem kohokoli z personálu. E2E: `22-tablet-prihlaseni`, `12-tablet-nastaveni`.

## 9. Revize 7. 12.: „hezčí, ale pořád jednoduchý“

Podle rešerše klinických dashboardů (vzdálené monitorování pacientů, nástroje na adherenci k PAP typu Care Orchestrator / AirView, sleep trackery) a zadání majitele „hezčí design, stejně přehledný“. Pravidla z §7 platí dál: žádné přechody, záře ani dekorativní ikony.

| Změna | Proč |
|---|---|
| Postranní menu v „noční modři“ (`.sidebar-night`, tmavý panel i ve světlém režimu) | silná identita bez dekorace, pracovní plocha zůstává světlá a klidná |
| Karty: rádius 14 px, tenký rámeček a velmi jemný stín (`--shadow-card`) | karta se odlepí od podkladu, bez modré záře |
| KPI karta se stavem má barevný proužek vlevo, změna je štítek | stejný jazyk jako pruhy ve worklistu |
| Worklist: typ varování jako barevný štítek, „Vyřízeno“ s ikonou | rychlejší čtení řádku |
| Hlavička pacienta jako karta: iniciály, tíže, adherence a noční pás (30 nocí) | nejdůležitější stav pacienta na jednom místě (§3.4) |
| Menu pacienta jako záložky s podtržením, přilepené nahoře | méně tlačítek, víc „aplikace“ |
| Hledání pacienta v menu (Alt+P) | vzor příkazové palety z moderních pracovních aplikací |
| Přihlášení: vlevo panel noční modři s nočním pásem | první dojem pro porotu |
| Přepínač Spánek / Cukr schovaný (`SHOW_PURPOSE_SWITCH` v `lib/purpose.ts`) | rozhodnutí majitele 7. 12.; modul Cukr zůstává na `/diabetes` |
