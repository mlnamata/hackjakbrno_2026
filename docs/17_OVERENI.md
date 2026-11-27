# 17 · Ověření přípravy (27. 11. 2026 večer)

## 1. Pokrytí poznámek z konzultace

| Oblast | Položka z konzultace | Kde v plánu | Úkoly (GitHub) | Stav |
|---|---|---|---|---|
| Zdroje dat a integrace | Nox a Prisma Cloud | M2, M3, docs/06 §2–3 | #14, #23, #26 | plán + vzorová data S001/S002 |
| | Přenos dat ze stroje na cloud | M3.6, docs/06 §3 | #26, #9 (pitch) | plán |
| | Report PDF → FHIR | M2.5 (**zvednuto na P1**), docs/06 §2 | #31, #23 | plán; PDF s fiktivní identitou připravená |
| | Export do zprávy: stejná šablona, jiná data | M4.1 | #24, #25 | plán; NIS-A/NIS-B konektory hotové |
| Databáze a identifikace | Sjednocení REDCap / Excel | M5.4, docs/06 §4 | #29, #14, #15 | plán |
| | Identifikace pacienta: RČ / jméno | M5.3, docs/05 §6 | #15 | fiktivní identity v PDF + datech hotové |
| Rozhraní pro lékaře | Kompletní dashboard | M6 | #34, #30 | plán |
| | Varování o nutnosti zásahu | M6.2, docs/05 §4.4 | #27, #34 | pravidla + demo příběhy v datech hotové |
| | Sledování efektivnosti léčby (grafy) | M6.3–6.4 | #35 | plán; data AHI/ESS/adherence hotová |
| Pacientská část | Pacientská aplikace | M1.7 | #39, #28 | plán |
| | Upozornění o nepoužívání přístroje | M1.8 | #28, #39 | plán; S011–S015 v datech |
| | Elektronický dotazník ESS | M1.2 | #33, #21 | **kostra funguje** (web + backend + FHIR) |
| | Ø věk pacientů 60 let | UX tabletu, generátor | #33, #42 | generátor Ø 60 let hotový |
| Metriky a čísla | 1 pacient = 20 min | pitch docs/12 §3 | #9, #10 | v pitchi |
| | Úspora 1 200 h | pitch | #9, #10, A4 v docs/16 | v pitchi |
| | Cena přístrojů 35–100 tis. Kč | pitch + VoZP docs/15 | #9 | v pitchi |

## 2. Co je ověřené automaticky

| Kontrola | Výsledek |
|---|---|
| Backend `pytest` + `ruff` | 15 testů OK, lint OK |
| Web `lint` + `build` (Next 16.4.6) | OK |
| Generátor dat (`--check`) | 62 pacientů, 6 300 resources, referenční integrita OK |
| Seed po dávkách (simulace) | 64 dávek, 0 nevyřešených referencí |
| S002 proti reportu prismaCLOUD | 291/365 nocí ≥ 4 h = 79,7 % (report 80 %), průměr užitých 7,31 h (report 7:14) |
| Demo příběhy | S011 poslední noci < 1,5 h → `non_use`; S019 9 dní bez dat |
| Kontrola RČ (`scripts/check_pii.py`) | žádné platné RČ v repu; skutečné devítimístné RČ by zachytila |
| Odkazy v dokumentaci | všechny relativní odkazy existují |
| `docker compose config` (iris i hapi) | OK |

## 3. Opraveno při ověření

- `scripts/seed_fhir.py`: pořadí resources podle referencí (dříve mohl DiagnosticReport odkazovat na Observation z další dávky → chyba na FHIR serveru).
- `RASPBERRY_PI.md` krok 4: proměnné z `.env` se exportují (`set -a`), jinak by seed běžel bez hesla.
- Health check backendu: timeout na FHIR 3 s (Docker healthcheck má limit 5 s).
- Issue #31: import PDF zvednutý na P1 (konzultace ho výslovně chce).

## 4. Co ověřit nejde odsud (ověří tým)

- Build IRIS for Health na Raspberry Pi (tady neběží Docker) → Claude-Pi, fallback HAPI.
- Tailscale Funnel ve síti hackathonu → Claude-Pi.
- Nasazení na Vercel s env → Claude-4.
- LOINC kódy označené „ověřit“ → Claude-1 (#16).
- Přesná kritéria, harmonogram a délka pitche → člověk (#43).
