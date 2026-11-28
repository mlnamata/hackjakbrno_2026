# 04 · Architektura a API kontrakty

> Zdroj pravdy pro architekturu a kontrakty FE ↔ BE. Změnu kontraktu (§5) udělej **nejdřív tady**, pak v kódu, a ohlas v R.U.Ch T1 jako `⚠️ KONTRAKT`.

## 1. Přehled

```
                 ┌────────────────────────── VERCEL ──────────────────────────┐
 Tablet (ESS) ──▶│ Next.js 16 (web/)                                          │
 Telefon (PWA) ─▶│  • UI: tablet, pacientská aplikace, dashboard, zprávy      │
 Lékař ─────────▶│  • /api/[...path] route handler = proxy + Bearer token     │
                 └──────────────────────────────┬─────────────────────────────┘
                                                │ HTTPS (Tailscale Funnel)
                 ┌──────────────── RASPBERRY PI (Docker Compose) ─────────────┐
                 │ FastAPI backend (pi/backend)                               │
                 │  ├─ routers/   API v1 (§5)                                 │
                 │  ├─ domain/    klinická logika (ESS, OSA, adherence, VZP)  │
                 │  ├─ importers/ Nox, prismaCLOUD, AirView, REDCap/Excel     │
                 │  ├─ reports/   šablony zpráv (Jinja2) → text/PDF/FHIR      │
                 │  ├─ connectors/ NIS-A (HL7 v2), NIS-B (FHIR), MDTcore      │
                 │  ├─ fhir/      klient, buildery, kódy                      │
                 │  └─ store.py   SQLite: kiosk tokeny, outbox, doručenky     │
                 │         │                                                  │
                 │         ▼                                                  │
                 │ InterSystems IRIS for Health (FHIR R4 /fhir/r4)            │
                 │   fallback: HAPI FHIR (/fhir)  = JEDNA klinická databáze   │
                 └────────────────────────────────────────────────────────────┘
```

## 2. Klíčová rozhodnutí

| # | Rozhodnutí | Proč |
|---|---|---|
| D-01 | Web na **Vercelu**, backend a FHIR na **Raspberry Pi** | požadavek týmu; Pi = „běží v nemocnici on-prem za 2 tis. Kč“ (pitch), data neopouštějí zařízení |
| D-02 | **FHIR R4 = jediný zdroj klinických dat**, SQLite jen stav aplikace. Všechna pacientská data včetně poznámek, zpráv, objednávek a termínů jsou v IRIS jako záznamy aplikace (docs/05 §3a, #82) | zadání: otevřené standardy, nezávislost na NIS, přenositelnost; stejný princip jako MDTcore |
| D-03 | **IRIS for Health** jako FHIR server, **HAPI** jako fallback, backend používá jen standardní FHIR REST | InterSystems cena (HJB 2025 ji měl), kompatibilita s MDTcore, a přitom žádný vendor lock-in |
| D-04 | Prohlížeč volá jen **same-origin `/api/*`**, route handler přidá `Authorization: Bearer` | žádné tajemství v prohlížeči, žádné CORS problémy |
| D-05 | Pi ven přes **Tailscale Funnel** (stabilní HTTPS URL), nouzově cloudflared | funguje za NAT hackathonové sítě, bez domény |
| D-06 | **Konektory NIS** za rozhraním `NisConnector`, aktivní NIS se přepíná za běhu | klíčová podmínka zadání (AMIS se bude měnit) + demo bod 4 |
| D-07 | Klinická logika **deterministicky v `app/domain/`** s testy, LLM jen návrhy | důvěra, auditovatelnost, MDR |
| D-08 | Zápis do FHIR jako **transaction s `PUT Type/id`** a čitelnými ID (`S001-…`) | idempotentní seed i importy, snadné citace a dohledání |
| D-09 | Při výpadku FHIR jde zápis z tabletu a předkontroly do **outboxu** (SQLite) a dosype se později. Ostatní zápisy vrátí 503, čtení vrací poslední známá data (docs/05 §3a) | tablet u pacienta nesmí selhat |
| D-10 | UI ukazuje **pseudonym** (`S001 · žena · 72 let`), RČ a jméno jen v MPI pro párování | GDPR, minimalizace |
| D-11 | Generování zpráv a importy **synchronně** (< 5 s), dlouhé AI úlohy jako job + polling | Vercel proxy timeout 25 s |
| D-13 | **IRIS for Health na Pi 5 (8 GB)** je potvrzený FHIR server; cílíme i na **cenu InterSystems** (FHIR + Vector Search) | rozhodnutí týmu 27. 11. |
| D-14 | **AI provider = Google Gemini** (klíč dodá tým), přepínač `AI_PROVIDER=mock\|gemini\|anthropic`, model ID jen v env; bez klíče běží `mock` | rozhodnutí týmu 27. 11.; stejné jako MDTcore (Gemini) |
| D-12 | Web má **offline demo režim** (`NEXT_PUBLIC_DEMO_OFFLINE=1`) nad `shared/contracts/examples/` | pitch nesmí stát na Wi-Fi |

## 3. Nasazení

| Část | Kde | Konfigurace |
|---|---|---|
| Web | Vercel, Root Directory `web`, auto deploy z `main` | `BACKEND_URL`, `BACKEND_TOKEN`, `DEMO_PASSWORD` ([web/.env.example](../web/.env.example)) |
| Backend + FHIR | Raspberry Pi, `pi/deploy/docker-compose.yml` | [pi/deploy/.env.example](../pi/deploy/.env.example), návod [RASPBERRY_PI.md](../RASPBERRY_PI.md) |
| Autodeploy Pi | systemd timer → `pi/deploy/autodeploy.sh` | změny `pi/backend/` za ≤ 1 min |
| R.U.Ch hub | Pi (`ruch-hub.service`, Funnel :8443) nebo Render | [10_RUCH.md](10_RUCH.md) |

## 4. Bezpečnost toku

1. Prohlížeč → Vercel: HTTPS, demo přihlášení personálu (`POST /api/auth` nastaví HttpOnly cookie `somnoflow_staff`, ochrana stránek přes `proxy.ts` a ochrana API v `app/api/[...path]/route.ts`), tablet a pacientská aplikace jen s tokenem v URL.
2. Vercel → Pi: HTTPS (Funnel), `Authorization: Bearer <API_TOKEN>`.
3. Pi interně: backend → FHIR na Docker síti, porty FHIR jen `127.0.0.1`.
4. Bez cookie personálu proxy propustí jen: `GET /api/v1/health`, `GET /api/v1/kiosk/sessions/{token}`, `POST /api/v1/kiosk/sessions/{token}/submit` `GET /api/v1/patient-app/{token}/summary|notifications` a `POST /api/v1/patient-app/{token}/ess-session`. Vše ostatní vyžaduje `somnoflow_staff` (když je nastavené `DEMO_PASSWORD`).

## 5. API kontrakty v1 (prefix `/api/v1`)

Konvence: JSON, `snake_case`, časy ISO 8601 (UTC), chyby `{"detail": "kód nebo text"}` s HTTP kódem. Pacient se vždy identifikuje pseudonymem `patient_id` (`S001`). OpenAPI běží na `/api/docs`.

### 5.1 Systém

| Metoda | Cesta | Odpověď | Stav |
|---|---|---|---|
| GET | `/health` | `{status, fhir: "ok"\|"down", version, nis_active}` | ✅ hotovo |

> ⚠️ **IRIS (ověřeno živě 27. 11.):** každý search s > 1000 výsledky vrací **HTTP 413 `SearchTooCostly`** (nezáleží na `_count`), např. `Observation?` bez filtru. Observation vždy filtruj `subject=`, nebo načti pacienta přes `Patient/{id}/$everything` (tak to dělá `app/services/datastore.py`: 62 pacientů / 6 543 resources < 1 s). Na Windows volej backend i IRIS přes `127.0.0.1`, ne `localhost` (fallback z IPv6 přidá ~2 s na každý dotaz).

### 5.2 Kiosk (tablet) a pacientská aplikace

| Metoda | Cesta | Tělo → odpověď | Stav |
|---|---|---|---|
| POST | `/kiosk/sessions` | `{patient_id, questionnaire: "ess"\|<id varianty>}` → `{token, url, expires_at}` (neznámá varianta 422; `ess` = vstupní dotazník) | C2 |
| GET | `/kiosk/sessions/{token}` | → `{patient_display, questionnaire: <FHIR Questionnaire>, template: <varianta>, expires_at, missing: ["body"\|"neck"\|"phone"\|"driving"]}`: `missing` = co v systému chybí, dotazník se na to zeptá | ✅ |
| POST | `/kiosk/sessions/{token}/submit` | `{answers: {"ess-1":0..3,…} (jen varianta s ESS), custom?: {linkId: bool\|číslo\|text}, height_cm?, weight_kg?, weight_method: "measured"\|"reported", neck_cm?, phone?, sms_consent?, driving?: "none"\|"b"\|"professional"}` (telefon se uloží jen se souhlasem) → `{questionnaire, ess_total\|null, interpretation\|null, bmi, stored: "fhir"\|"outbox", fhir_ids[]}` | ✅ kostra (token `demo`) |
| GET/POST/PUT/DELETE | `/questionnaires[/{id}]` | Varianty dotazníku (personál, `/kiosk/dotazniky`). `{name, description, ess: bool, body: bool, questions: [{linkId, text, type: "yesno"\|"choice"\|"scale"\|"number"\|"text", options[], required}]}`. Předvolby `vstupni` (původní ESS + výška a váha), `kontrola-pap`, `uvodni-anamneza`, `jen-ess` jsou jen ke čtení (409). Vlastní varianty = FHIR `Questionnaire` (tag questionnaire-template), odpovědi na vlastní otázky = `QuestionnaireResponse` `{BASE}/Questionnaire/tablet/<id>` s textem otázek, bez skóre | ✅ |
| GET | `/patient-app/{token}/summary` | → `{patient_display, last_night:{date, usage_h, ok}, adherence_7d, adherence_30d, next_visit, notifications[]}` | C2 |
| GET | `/patient-app/{token}/notifications` | → `[{id, created_at, kind: "non_use"\|"visit"\|"questionnaire", title, text, read}]` | C2 |
| POST | `/kiosk/tablets/register` | `{name, id?}` → `{id, name}`: tablet vstoupí do režimu tablet (`/tablet`), `id` je tajné a drží si ho tablet | ✅ |
| POST | `/kiosk/tablets/{id}/poll` | → `{session: {token, url} \| null}`: hlášení každé 3 s, relaci vydá jednou; 404 = tablet se zaregistruje znovu | ✅ |
| GET | `/kiosk/tablets` | → `[{id, name, online, waiting, last_seen}]` (personál; online = hlášení do 20 s) | ✅ |
| POST | `/kiosk/tablets/{id}/open` | `{patient_id: "Sxxx"\|"demo"}` → `{tablet, token, patient_display}`; 404 `unknown_tablet`, 409 `tablet_offline` | ✅ |
| DELETE | `/kiosk/tablets/{id}` | → `{deleted: true}` (odebrání nedostupného tabletu) | ✅ |
| GET | `/patient-app/{token}/values` | → `{patient_display, device, nights[30], summary_30d, ess[], bmi[], targets:{usage_h, adherence_pct, ahi_max, leak_p95_max, ess_normal_max}}`: moje hodnoty v mobilní aplikaci (#64) | ✅ |
| GET | `/patient-app/{token}/components` | → `{components:[{code, label, entitled_now, due}], requests:[…]}` | ✅ |
| POST | `/patient-app/{token}/component-requests` | `{components:["maska"\|"filtry"\|"hadice"\|"zvlhcovac"], note?}` → `{id, status:"open", status_label, …}`; požádat jde i bez nároku | ✅ |
| GET | `/component-requests?status=active\|open\|ready\|done\|rejected` | → `[{id, patient_id, patient_display, components, labels, note, status, entitled:{code: bool}}]` (personál, výchozí `active` = open + ready) | ✅ |
| POST | `/component-requests/{id}/status` | `{status: "open"\|"ready"\|"done"\|"rejected"}` → `{id, status, status_label}` | ✅ |
| POST | `/patient-app/nia/login` | `{means: "eobcanka"\|"mobilni-klic"\|"bankid", rc}` → `{token, url, means, patient_display}`: **simulace** přihlášení přes Identitu občana (NIA), pacient podle RČ v MPI; 404 `not_a_patient`; `NIA_SIMULATION=0` vypne (503). V produkci skutečná NIA (SAML/OIDC) | ✅ simulace |
| GET/POST | `/patient-app/{token}/diary` | `{kind: "nemoc"\|"maska"\|"spatny_spanek"\|"cesta"\|"jine", date_from, date_to?, note?}` → zápis deníku pacienta; DELETE `…/diary/{id}`. Lékař: `GET /patients/{id}/diary`. Nemoc / maska / cesta se u varování `non_use` a `low_adherence` připíše do textu jako souvislost, závažnost se nemění | ✅ |
| GET | `/patient-app/{token}/sick` | `{excused_nights, excused_dates[], open_episode, long_sickness, max_nights}`; `POST …/diary/{id}/close` = „Už jsem zdravý/á“; lékař `POST /patients/{id}/sick/{entry_id}/extend {until, note?}`; `pap/summary` má `excused_nights[]`; nemoc v deníku max. 7 dní zpětně (422 `too_far_back`), docs/05 §4.3b | ✅ |
| GET/POST | `/patient-app/{token}/notes` | `{text (≤2000), note_date?, shared?, for_visit?}`; PUT/DELETE `…/notes/{id}` (měkké smazání); personál `GET /patients/{id}/notes` jen sdílené, docs/28 §F1 | ✅ |
| GET/POST | `/patient-app/{token}/threads` | `{topic: maska\|pristroj\|termin\|vysetreni\|jine, text ≤2000}`, max 10 nových vláken za 24 h (429); `GET …/threads/{id}` (označí odpovědi přečtené), `POST …/threads/{id}/messages {text}` (uzavřené 409), `POST …/threads/{id}/image` (PNG/JPEG/WEBP ≤2 MB podle obsahu, jinak 413/415); cizí vlákno 404. Personál: `POST /threads {patient_id, topic: zadost\|…, text, author_label?}` (personál začne konverzaci, 201; neznámý pacient 404), `GET /threads?status=active\|open\|answered\|closed\|all`, `GET /threads/{id}`, `POST /threads/{id}/messages {text, author_label?, ai_suggested?}`, `POST /threads/{id}/assign {assigned_to}`, `POST /threads/{id}/close`, `GET /threads/unread-count`. Příloha od pacienta: `POST /patients/{pid}/files/{id}/ocr` → `{text, method, ocr_available, import_kind}` (návrh k ověření), potvrzený text `POST /patients/{pid}/documents {…, ai: true, source_file}` = DocumentReference s `relatesTo` na soubor a AIAST. Odpověď = upozornění `kind: message` v aplikaci; FHIR `Communication` (outbox). docs/28 §F2 | ✅ |
| GET/PUT/DELETE | `/patient-app/{token}/email` | `{email, consent: true, prefs: {message, aids, visit, questionnaire, non_use, weekly}}` → ověřovací e-mail (48 h), do ověření nic; `POST …/email/resend`; veřejné `GET /email/verify?k=`, `GET /email/unsubscribe?k=`; personál `GET /patients/{id}/email` jen `{has_email, verified, unsubscribed, masked}`, `GET /email/log`. Max 1 e-mail stejného druhu / 12 h, texty bez zdravotních údajů. `EMAIL_PROVIDER=log\|smtp\|webhook`, `SMTP_HOST/PORT/USER/PASSWORD`, `EMAIL_FROM`, `EMAIL_WEBHOOK_URL/TOKEN`. FHIR `Consent` kanál e-mail (odvolání = inactive). docs/28 §F3 | ✅ |
| POST | `/patient-app/{token}/ess-session` | → `{token, url, expires_at}`: jednorázová relace ESS pro pacienta z tokenu aplikace (dotazník před kontrolou), `device` = „Aplikace pacienta“ | C2 |

### 5.3 Pacienti

| Metoda | Cesta | Tělo → odpověď | Stav |
|---|---|---|---|
| POST | `/patients` | `{rc}` → `{status: "existing"\|"created", patient_id, display, source, masked: {initials, birth_year, sex, insurer}, exchange, conflicts[], stored}`; 422 `invalid_rc`, 404 `not_in_nis`, 409 `manual_review_needed` | ✅ příjem z aktivního NIS, [06](06_KONEKTORY.md) §1 |


| Metoda | Cesta | Odpověď | Stav |
|---|---|---|---|
| GET | `/patients?q=&severity=&adherence=&has_alerts=` | `[PatientRow]` | C2 |
| GET | `/patients/lookup?q=&family=&given=&rc=&birth_date=&pid=&limit=` | `[{id, display, initials, birth_year, rc_masked, dg, on_pap}]`: vyhledání v MPI (pop-up Alt+P). Hledá podle jména (bez diakritiky, prefix), RČ, data narození, pseudonymu; `q` = rychlé hledání. **Vrací jen pseudonym a masku**, nikdy jméno ani celé RČ | ✅ |
| GET | `/patients/{id}` | `PatientDetail` | C2 |
| GET | `/patients/{id}/questionnaires` | `[{id, kind: "ess"\|"precheck", title, date, total, label, items?:[{link_id, text, value}], anthropometry?, problems?, components?, note?}]`: dotazníky ve složce pacienta, nejnovější první | ✅ |
| GET | `/patients/{id}/app` | → `{patient_id, token, url, created_at}`: odkaz pacienta do mobilní aplikace pro QR (#68), jeden platný na pacienta | ✅ |
| POST | `/patients/{id}/app/rotate` | → nový odkaz, dosavadní okamžitě neplatí (ztracený telefon); porota (demo) nesmí | ✅ |
| GET | `/products?include_inactive=` | katalog pomůcek `[{id, category, category_label, name, manufacturer, sizes[], note, active, image_url}]`; POST `/products` (nový), PUT `/products/{id}` | ✅ |
| POST/GET | `/products/{id}/image` | nahrání obrázku personálem (multipart `file`, PNG/JPEG/WEBP do 2 MB, typ podle obsahu), čtení obrázku | ✅ |
| GET/POST | `/patients/{id}/prescriptions` | předpis pomůcek `{items:[{product_id, size?, qty}], note?, request_id?}`; vrací položky s `entitled`; `request_id` označí žádost pacienta „ready“ | ✅ |
| GET | `/appointments/context?patient_id&start&kind&ignore_id` | `{nis, nis_error, exchange, items:[{start,end,title,department,category,source}], hints:[{severity,code,text}]}`: další vyšetření pacienta při objednání (spánkové centrum + jiná oddělení z NIS `fetch_schedule`), docs/26 | ✅ |
| GET | `/patients/{id}/timeline` | `[{date, kind: "questionnaire"\|"diagnostics"\|"titration"\|"device"\|"visit"\|"report"\|"alert", title, summary, fhir_ref}]` | C2 |
| GET | `/patients/{id}/observations?code=ess-total,ahi,bmi&from=&to=` | `{code: [{date, value, unit, source}]}` | C2 |
| GET | `/patients/{id}/pap/nightly?days=90` | `[{date, usage_h, ahi, leak_p95_l_min, pressure_median_cmh2o, humidifier}]` | C2 |
| GET | `/patients/{id}/pap/summary?days=30` | `PapSummary` | C2 |

```jsonc
// PatientRow
{ "id": "S001", "display": "S001 · žena · 72 let", "sex": "female", "age": 72,
  "dg": {"code": "G47.3", "text": "OSA"}, "severity": "severe", "ahi_diag": 38.8, "ahi_residual": 0.1,
  "ess_last": 8, "ess_delta": -2, "on_pap": true, "adherence_30d_pct": 63.3, "adherence_category": "risk",
  "alerts": [{"code": "non_use", "severity": "high", "text": "3 noci po sobě < 4 h"}], "next_visit": "2026-12-03" }
// PatientDetail = PatientRow + { "conditions": [...], "medications": [...], "device": {"model","mode","settings","issued"},
//   "anthropometry": {"height_cm","weight_kg","bmi","neck_cm","date"}, "entitlements": {...}, "vzp_code": {"code","text"} }
// PapSummary
{ "days": 30, "nights_total": 30, "nights_used": 26, "nights_ge4h": 19, "pct_ge4h": 63.3, "category": "risk",
  "avg_usage_h_all": 4.6, "avg_usage_h_used": 5.3, "ahi_mean": 2.1, "leak_p95_l_min": 18.0,
  "pressure_median_cmh2o": 8.2, "vzp_code": {"code": "99978", "text": "…"} }
```

### 5.4 Varování (worklist lékaře)

| Metoda | Cesta | Odpověď | Stav |
|---|---|---|---|
| GET | `/alerts?status=open` | `[{id, patient_id, patient_display, code, severity: "high"\|"medium"\|"low", text, evidence: {...}, created_at, status}]` | C2 |
| POST | `/alerts/{id}/ack` | `{note?}` → alert se stavem `acknowledged` (nezmizí z historie) | C2 |
| POST | `/notifications/dispatch` | ruční kontrola nepoužívání: SMS pacientovi po 3 nocích, zpráva lékaři po 5 → `{sent, notifications[], doctor_messages[], failed[], skipped[]}` | ✅ [19](19_UPOZORNENI_SMS.md) |
| GET | `/notifications/config` | nastavení upozornění bez tajných údajů | ✅ |
| GET/PUT/DELETE | `/patients/{id}/contact` | telefon a souhlas se SMS (`PUT {phone, consent: true}`; bez souhlasu 422; telefon se vrací maskovaný) | ✅ |
| GET | `/staff/messages?unread=true` | zprávy pro lékaře `[{id, created_at, patient_id, title, text, severity, read}]` | ✅ |
| POST | `/staff/messages/{id}/read` | označit jako přečtené | ✅ |

Kódy varování (pravidla v `app/domain/alerts.py`, prahy v [05_FHIR_MODEL.md](05_FHIR_MODEL.md) §4): `non_use`, `low_adherence`, `high_leak`, `residual_ahi`, `ess_worse`, `entitlement_due`, `visit_due`, `missing_data`, `data_mismatch`.

### 5.5 Importy

| Metoda | Cesta | Tělo → odpověď | Stav |
|---|---|---|---|
| POST | `/imports` | multipart `file` + `kind: "nox"\|"prismacloud"\|"airview"\|"redcap"\|"excel"` + `patient_id?` → `ImportPreview` | C2 |
| GET | `/imports/{id}` | → `ImportPreview` | C2 |
| POST | `/imports/{id}/confirm` | `{edits?}` → `{status: "imported", fhir_ids[], provenance_id}` | C2 |

```jsonc
// ImportPreview
{ "id": "imp-…", "kind": "nox", "status": "needs_review", "patient_id": "S001",
  "match": {"method": "rc"|"name_dob"|"manual", "confidence": 1.0},
  "tables": [{"key": "respiracni_udalosti", "title": "Přehled respiračních událostí",
              "columns": ["Událost", "Celkem /h", "Na zádech", "Na boku", "Počet"], "rows": [[...]]}],
  "values": {"ahi": 38.8, "odi": 34.6, "t90_pct": 17.8},
  "warnings": [{"code": "tst_mismatch", "text": "Součet stadií 313.4 min ≠ TST 353 min", "severity": "medium"}],
  "source": {"filename": "…", "extraction": "parser"|"ocr"|"ai"} }
```

### 5.6 Zprávy

| Metoda | Cesta | Tělo → odpověď | Stav |
|---|---|---|---|
| GET | `/report-templates` | `[{id: "ambulantni-kontrola-pap"\|"pg"\|"psg-titrace"\|"zaverecna"\|"zadost-pap", title}]` | C2 |
| POST | `/reports` | `{patient_id, template, encounter_date?}` → `Report` (draft) | C2 |
| GET/PUT | `/reports/{id}` | `Report` / `{sections}` | C2 |
| POST | `/reports/{id}/ai-draft` | `{section_keys[]}` → `Report` (sekce s `ai: true`, `provenance.ai_model`); 409 finální zpráva, 422 neznámá sekce, 502 AI nedostupná. `AI_PROVIDER=gemini` + klíč + `AI_MODEL` volá Gemini, jinak `mock` (text pravidel beze změny, jen ukázka toku). Prázdná sekce → „údaj chybí“ | ✅ `app/ai/draft.py` |
| GET | `/patients/{id}/insurance-export` | PDF pro pojišťovnu (5 dokumentů), `?format=json` = přehled stavu ([25](25_ERECEPT_EPOUKAZ.md) §5) | ✅ |
| GET | `/patients/{id}/order-draft` | předvyplněná objednávka pomůcek (položky, nároky, odůvodnění) | ✅ |
| POST | `/orders/check` | `{patient_id, items[{code, qty, size?}]}` → `{warnings[{key, code, severity, item, text}]}` | ✅ |
| POST | `/orders` | `{patient_id, items, acknowledged[keys], justification?, signed_by?, request_id?}` → objednávka; 409 `unacknowledged_warnings`, 503 `erecept_not_configured` ([25](25_ERECEPT_EPOUKAZ.md)) | ✅ |
| POST | `/reports/{id}/finalize` | `{signed_by, confirm_incomplete?}` → `{status: "final", composition_id}`; při blokujícím varování (`warnings[].blocking`, např. chybějící ORL u šablony `zadost-pap`) bez `confirm_incomplete` vrací 409 `incomplete_confirm_required` se seznamem chybějícího | C2 |
| GET | `/reports/{id}/export?format=text\|pdf\|fhir\|hl7` | soubor | C2 |
| POST | `/reports/{id}/send` | `{nis?: "nis-a"\|"nis-b"}` → `Delivery` | C2 |

```jsonc
// Report
{ "id": "S001-rep-20261127-01", "patient_id": "S001", "template": "pg", "status": "draft"|"final",
  "title": "Zpráva z polygrafického vyšetření",
  "sections": [{"key": "zaver", "title": "Závěr", "text": "…", "ai": false, "edited": true}],
  "tables": [ /* stejný tvar jako ImportPreview.tables */ ],
  "text_mono": "celá zpráva v neproporcionálním písmu, tabulky zarovnané mezerami",
  "warnings": [], "provenance": {"sources": ["DiagnosticReport/S001-pg-20261030"], "ai_model": null} }
```

### 5.7 Integrace (NIS)

| Metoda | Cesta | Odpověď | Stav |
|---|---|---|---|
| GET | `/connectors` | `[{id, name, description, active}]` | ✅ hotovo |
| PUT | `/connectors/active` | `{nis: "nis-a"\|"nis-b"}` → `{nis_active}` | ✅ hotovo |
| POST | `/connectors/test-send?nis=` | → `Delivery` | ✅ hotovo |
| GET | `/sim/{nis}/inbox?limit=20` | `[{id, created_at, nis, patient_id, content_type, payload, status}]` | ✅ hotovo |

`Delivery = {nis, status: "delivered"|"queued"|"failed", content_type, delivery_id, payload_preview}`

### 5.8 Analytika a výzkum

| Metoda | Cesta | Odpověď | Stav |
|---|---|---|---|
| GET | `/analytics/overview` | `{patients, on_pap, severity: {mild,moderate,severe}, adherence: {good,risk,poor}, ess_mean_change, open_alerts, minutes_saved_estimate}` | C2 |
| GET | `/analytics/cohort?ahi_min=&ahi_max=&adherence_min=&adherence_max=&age_min=&age_max=&on_pap=&severity=` | `[PatientRow]` | ✅ hotovo (#30) |
| GET | `/analytics/benchmark` | `{source, today, vozp: <data/externi/vozp_agregaty.json>, center: {stejné klíče z kohorty centra}, comparison: [{label, center, vozp, unit, note}]}` | ✅ hotovo (#19) |
| GET | `/analytics/time-saved?period=today\|week\|all` | `{period, minutes, by_activity: {questionnaire, diagnostics_import, pap_import, report}, counts, assumptions}`: jen akce v ClinicFlow (ESS bez tagu synthetic, potvrzené importy, finalizované zprávy) | ✅ hotovo (#46) |
| GET | `/telemetry/eligible` | `[{patient_id, patient_display, last_data, nights, summary, last_25268, alerts, status: "proposal", note}]` = kandidáti (≥ 14 z 30 nocí s daty, bez 25268 za `TELEMETRY_PERIOD_DAYS`=90, **podmínky neověřeny**) | ✅ hotovo (#44) |
| POST | `/telemetry/{patient_id}/record` | `{note?, signed_by?}` → `{status, stored, procedure_id, composition_id, text}` (Procedure 25268 + Composition), 409 když není kandidát | ✅ hotovo (#44) |
| GET | `/search/similar?patient_id=&top=5` | `{engine: "iris"\|"python", patient_id, features[], results: [{patient_id, patient_display, score, severity, ahi_diag, age, on_pap, adherence_30d_pct, adherence_category, ahi_residual}]}` | ✅ hotovo (#47) |
| GET | `/search/reports?q=&top=5` | `{engine, model, query, results: [{id, patient_id, patient_display, source, date, title, text, score}]}` | ✅ hotovo (#47) |
| POST | `/search/reindex` | `{engine, reports, patients, model, dim?}`: přeindexuje IRIS tabulky `SOMNO.ReportChunk` a `SOMNO.PatientVector` | ✅ hotovo |
| GET | `/export/csv` · `/export/fhir-ndjson` | pseudonymizovaný export | C2 (P2) |

## 6. Frontend: routy

| Route | Kdo | Obsah |
|---|---|---|
| `/` | personál | přihlášení (demo heslo) → přesměrování na `/dashboard` |
| `/dashboard` | lékař | KPI, worklist varování, rychlé akce |
| `/pacienti` · `/pacienti/[id]` | lékař | seznam s filtry · detail (záložky Přehled, Diagnostika, PAP terapie, Dotazníky, Zprávy) |
| `/pacienti/[id]/zprava/[reportId]` | lékař | editor zprávy, export, odeslat do NIS |
| `/import` | lékař/sestra | nahrání souboru → kontrola → potvrzení |
| `/kiosk` | sestra | vytvoření QR pro pacienta |
| `/dotaznik/[token]` | pacient (tablet) | ESS krokovaně + antropometrie |
| `/pacient/[token]` | pacient (telefon) | pacientská aplikace (PWA) |
| `/integrace` | demo | přepínač NIS, schránky NIS-A/NIS-B vedle sebe |
| `/vyzkum` | lékař | kohorty, benchmark VoZP, export |

### 6.1 Vzhled (rozhodnutí 27. 11.: klidný klinický styl)

> **Aktuální design systém: [24_DESIGN.md](24_DESIGN.md)** (28. 11., Claude-3): noční modř `#1D3A6B`, písmo Atkinson Hyperlegible, tíže OSA jako ukazatel, adherence jako semafor, AI fialová s přerušovaným okrajem, noční pás v detailu pacienta.

- Bílá plocha, tmavě modrá jako hlavní barva, hodně prostoru, velké písmo (základ 18 px, na iPadu 20 px), kontrast WCAG AA.
- Tři oddělené barevné systémy: **tíže OSA** (lehká/střední/těžká), **adherence** (dobrá/riziko/nedostatečná), **AI obsah** (vlastní odstín + štítek „návrh AI“). Barvu vždy počítá kód.
- Žádné dekorace bez funkce; čísla a stav pacienta na první pohled (pacienti a lékaři kolem 60 let).
- Stejný styl má pitch deck (`pitch/`), aby demo a slidy vypadaly jako jeden produkt.

## 7. Struktura backendu (cílová)

```
pi/backend/app/
  main.py, config.py, auth.py, store.py
  routers/     health, kiosk, patient_app, patients, alerts, imports, reports, connectors, analytics
  domain/      ess.py, sleep.py, alerts.py, mpi.py (RČ mod 11, párování)
  importers/   nox.py, prismacloud.py, airview.py, redcap.py, excel.py
  reports/     templates/*.j2, render.py (text_mono, html→pdf), fhir_export.py
  connectors/  base.py, registry.py, nis_a_hl7v2.py, nis_b_fhir.py, mdtcore.py
  fhir/        client.py, codes.py, resources.py (C1)
  seed/        (C1)
  ai/          provider.py (mock | gemini | anthropic), prompts/, embeddings.py (pro IRIS Vector Search)
```
