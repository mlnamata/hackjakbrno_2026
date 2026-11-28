# 22 · Předkontrolní mikro-dotazník (48 h před kontrolou)

Pacient vyplní před ambulantní kontrolou krátký dotazník v aplikaci. Ambulance se sejde s předvyplněnou zprávou a seznamem komponent, které pacient skutečně potřebuje (např. „jen filtry a zvlhčovač“), a ušetří se přepisování a dohadování u kontroly.

## Jak to funguje

| Kdy | Co se stane |
|---|---|
| **7 dní před kontrolou** | v pacientské aplikaci (`/aplikace/{token}`) se objeví tlačítko „Vyplnit dotazník před kontrolou (2 minuty)“ |
| **2 dny před kontrolou** (`PRECHECK_NOTIFY_DAYS`) | v aplikaci přibude upozornění „Dotazník před kontrolou“ a pacientovi (se souhlasem a telefonem) odejde **SMS s odkazem** `{PUBLIC_BASE_URL}/aplikace/{token}/pred-kontrolou`. Jednou za kontrolu, jako ostatní upozornění ([19](19_UPOZORNENI_SMS.md)). |
| **Pacient dotazník vyplní** | ESS (8 situací), potíže s léčbou (maska, únik, sucho, tlak, hluk, jiné), poznámka, komponenty (maska, filtry, hadice, zvlhčovač). **Komponentu lze vybrat jen s nárokem** ([05](05_FHIR_MODEL.md) §4.6), jinak backend vrátí 422. |
| **Po odeslání** | ESS se uloží do FHIR (QuestionnaireResponse + Observation) stejně jako z tabletu, odpovědi zůstanou v tabulce `precheck_responses` a **lékař je uvidí** v Přehledu v „Nové dotazníky od pacientů“ (štítek „Před kontrolou (aplikace)“) |
| **Zpráva z kontroly** | šablona `ambulantni-kontrola-pap` přidá sekci „Subjektivně (dotazník pacienta před kontrolou)“ (ESS, potíže, poznámka) a v doporučení **jen komponenty, které pacient vybral a má na ně nárok**; když nevybral nic, napíše „nepřeje si žádné náhradní komponenty“ |

Odpovědi platí 15 dní. Bez veřejné adresy (`PUBLIC_BASE_URL`) se SMS neposílá (nemá co nést), upozornění v aplikaci funguje.

## API

| Metoda | Cesta | Poznámka |
|---|---|---|
| GET | `/patient-app/{token}/precheck` | stav: `due`, `visit_date`, `already_submitted`, dotazník, nabídka potíží a komponent s `entitled_now` |
| POST | `/patient-app/{token}/precheck` | `{answers: {ess-1..8}, problems[], components[], note?}` → `{ess_total, interpretation, components, stored}`; 409 `not_due`, 422 `not_entitled: …` |

Obě cesty jsou veřejné přes token aplikace (`web/src/proxy.ts`), jako souhrn a upozornění pacientské aplikace. Token `demo-Sxxx` je vždy „k dispozici“, aby šlo dotazník ukázat i bez blížící se kontroly.

## Nastavení

| Proměnná | Výchozí | Význam |
|---|---|---|
| `PRECHECK_NOTIFY_DAYS` | 2 | kolik dní před kontrolou přijde upozornění a SMS |
| `PUBLIC_BASE_URL` | – | adresa webu pro odkaz v SMS (např. `https://somnoflow.reachout.cz`) |

## Vyzkoušení

Demo: `https://<adresa>/aplikace/demo-S002`, tlačítko „Vyplnit dotazník před kontrolou“, vybrat filtry a zvlhčovač, odeslat. Potom u S002 vytvořit zprávu „Kontrola PAP“ a v doporučení jsou jen vybrané komponenty. Testy: `pi/backend/tests/test_precheck.py`, E2E `tests/e2e/specs/09-predkontrolni-dotaznik.spec.ts`.

## Co ověřit

- [ ] Znění otázek a nabídka potíží s MVDr. Pavlackou ([21](21_OTAZKY_PRO_ZADAVATELKU.md)).
- [ ] Okno 7 dní a upozornění 48 h předem, zda ambulanci vyhovuje.
- [ ] Souhlas se SMS, odkaz v SMS nese jen náhodný token, ne identitu.
- [ ] Skutečný termín kontroly: bere se z `Appointment` v datech, bez termínu dotazník nejde (kromě dema).
