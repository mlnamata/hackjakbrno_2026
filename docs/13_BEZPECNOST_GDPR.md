# 13 · Bezpečnost, GDPR, MDR a AI Act

## Data v projektu

| Data | Kde | Pravidlo |
|---|---|---|
| Podklady výzvy (FN Brno) | `data/zadani/` | vymyšlená data pro soutěž, přerasterizovaná, začerněná místa doplněná jednotnou fiktivní identitou |
| Přepis vzorových pacientů | `data/extrahovano/` | pseudonym S001/S002, věk posunutý, bez identifikátorů |
| Syntetická kohorta | `data/synthetic/`, FHIR na Pi | vygenerovaná, `meta.tag synthetic`, RČ s neplatnou kontrolní číslicí |
| Data VoZP (jiná výzva) | **mimo git**, jen na Pi/noteboocích | do repa jen agregáty za celou kohortu (`data/externi/vozp_agregaty.json`) |

Fiktivní RČ v repu mají vždy neplatnou kontrolní číslici; CI (`scripts/check_pii.py`) zablokuje každé platné nebo devítimístné RČ.

Repo je **veřejné**. Cokoli s jménem, RČ, adresou nebo datem narození skutečné osoby do něj nikdy nepatří (ani v testech a screenshotech).

## Principy (privacy by design)

- **Minimalizace:** UI ukazuje pseudonym, věk a pohlaví. RČ a jméno jen v MPI pro párování.
- **On-prem:** backend i FHIR server v síti nemocnice (demo: Raspberry Pi), ven jen přes šifrovaný tunel s tokenem.
- **Audit:** `Provenance` u importů, zpráv a AI návrhů, audit log v SQLite.
- **Člověk rozhoduje:** nic se nestane oficiálním záznamem bez potvrzení lékařem; AI obsah označen `AIAST` a vizuálně.
- **Komunikace s pacientem:** SMS jen s uloženým souhlasem a telefonem, bez souhlasu se telefon neukládá, odvolání ho maže, telefon se zobrazuje maskovaný, text SMS neuvádí diagnózu. V demu simulované ([19](19_UPOZORNENI_SMS.md) §3).

## AI

- Výchozí `AI_PROVIDER=mock`. Tým použije **Google Gemini** (klíč dodá), jen nad syntetickými/fiktivními daty.
- Bezplatná úroveň Gemini API může data použít ke zlepšování služeb a v EHP nemusí být dostupná: používej placenou úroveň (ověřit podmínky u klíče). V produkci zpracování v EU (Vertex AI v EU regionu) nebo on-prem model a smlouva o zpracování.
- AI nikdy nepočítá skóre, prahy ani varování.

## Regulace (co říct porotě)

- **GDPR:** zdravotní údaje = zvláštní kategorie (čl. 9), zpracování pro poskytování péče, DPIA před pilotem.
- **MDR:** software pro administrativu, sběr dat a zobrazení bez diagnostických závěrů typicky není zdravotnický prostředek; varování o adherenci a výpočty skóre posoudit (pravidlo 11). Deterministická, testovaná logika usnadní certifikaci.
- **AI Act:** asistenční AI pro extrakci a návrh textu s lidským dohledem; transparentnost (označení AI obsahu) splněna.
- **ESS licence:** Epworth Sleepiness Scale je chráněná autorským právem (M. W. Johns, licence přes Mapi Research Trust), pro produkci ověřit licenci českého znění.

## Provozní bezpečnost

- Tajné hodnoty jen v `.env` (necommitují se), token Vercel ↔ Pi rotovat po hackathonu.
- Porty FHIR jen `127.0.0.1`, výchozí heslo IRIS změněno.
- Po hackathonu: vypnout Funnel, smazat syntetická data z veřejných míst, revokovat tokeny.
