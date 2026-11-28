# 07 · Kompatibilita s Rakhaton2026 (MDTcore)

[Plokar/Rakhaton2026](https://github.com/Plokar/Rakhaton2026) je projekt **MDTcore** z Rakathonu 2026 (zadání Asseco + InterSystems): AI asistent pro onkologické konzilium. Stack: **Next.js 16 na Vercelu**, **Django 5.2 + DRF na VPS**, **InterSystems IRIS for Health jako FHIR R4 server** (zdroj pravdy), Postgres jen pro stav aplikace.

## 1. Co máme společné záměrně

| Oblast | MDTcore | ClinicFlow | Dopad |
|---|---|---|---|
| Frontend | Next.js 16, Tailwind 4, shadcn, Vercel | totéž | sdílené komponenty a design, stejné skills (`.claude/skills/` převzaté z MDTcore, MIT/Apache) |
| Proxy FE → BE | same-origin `/api/*` (D-003) | same-origin `/api/*` přes route handler | stejný bezpečnostní model |
| Klinická DB | IRIS for Health, FHIR R4 `/fhir/r4` | IRIS for Health, FHIR R4 `/fhir/r4` (fallback HAPI) | **jeden FHIR server může sloužit oběma** |
| Zápis | transaction `PUT Type/id`, čitelná ID `P03-…` | transaction `PUT Type/id`, čitelná ID `S001-…` | různé prefixy, žádné kolize |
| Pseudonymizace | hlavička `P03 · muž · 67 let` | `S001 · žena · 72 let` | stejné UX pravidlo |
| AI | jen návrh, citace, Provenance, `AIAST` | totéž | stejná „zodpovědná AI“ |
| Stav aplikace | Postgres | SQLite (Pi) | oddělené, nesdílí se |

Rozdíl: backend MDTcore je Django, náš FastAPI (lehčí pro Raspberry Pi). Rozhraní mezi projekty je **FHIR**, ne Python kód, takže na frameworku nezáleží.

## 2. Jak projekty propojit (scénáře)

1. **Spánek jako komorbidita v onkologickém konziliu.** OSA zvyšuje perioperační a anesteziologické riziko. ClinicFlow pošle do FHIR serveru MDTcore souhrn: `Condition` G47.3 (`category` komorbidita, stejně jako jejich dataset), `Observation` AHI, ESS, adherence PAP, `Device` (PAP). Chirurg v MDTcore uvidí „OSA těžká, na CPAP, adherence 80 %“.
2. **Sdílený FHIR server.** Oba systémy nad jednou instancí IRIS (různé prefixy ID, `meta.tag` projektu). Na Pi jen tehdy, když má RAM.
3. **Sdílené UI komponenty** (karta pacienta, časová osa, AI blok) jako budoucí balíček.

## 3. Kontrakt mostu (P2, `pi/backend/app/connectors/mdtcore.py`, vlastník Claude-1)

✅ **Hotovo (#18), ověřeno živě nad IRIS (scénář 2, sdílený server):** `POST /api/v1/connectors/mdtcore/send?patient_id=S001` → transaction do `MDTCORE_FHIR_URL` (prázdné = simulátor, schránka `GET /api/v1/sim/mdtcore/inbox` pro stránku /integrace), `GET /api/v1/connectors/mdtcore` = cíl a párování. Párování `MDTCORE_PATIENT_MAP` (výchozí `S001:P03,S002:P07`), nespárovaný pacient se neodešle (404). Pacient `P03` musí v cílovém serveru existovat (IRIS kontroluje reference). V MDTcore se objeví jen jejich ID, pseudonym ClinicFlow je jen v Provenance.entity.

- Konfigurace: `MDTCORE_FHIR_URL`, `MDTCORE_FHIR_USER`, `MDTCORE_FHIR_PASSWORD`.
- Párování pacienta: `Patient.identifier` (RČ v produkci, v demu mapovací tabulka `S001 ↔ P03`).
- Odesílané resources (transaction PUT): `Condition/{mdtPid}-sleep-osa`, `Observation/{mdtPid}-sleep-ahi`, `…-sleep-ess`, `…-sleep-pap-adherence`, `Device/{mdtPid}-sleep-pap`, `Provenance/{mdtPid}-sleep-prov` (agent `Device/somnoflow`).
- Kódy: MKN-10 pro diagnózu, naše `sleep-metric` (CodeSystem publikovaný v `shared/fhir/`), UCUM jednotky.

## 4. Co z MDTcore převzít (s jejich souhlasem, licenci repa ověřit)

- Pravidla FHIR klienta pro IRIS (search parametry, které IRIS tiše ignoruje; `SELECT TOP n` v IRIS SQL).
- Inicializace FHIR serveru v IRIS (my máme ekvivalent v `pi/deploy/iris/iris.script`).
- Vzor `Provenance` + `meta.security AIAST` pro AI obsah.
- Přístup k pitchi a hodnoticím kritériím (viz [01](01_RESERSE_VITEZU.md)).
