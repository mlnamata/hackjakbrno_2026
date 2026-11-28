#!/usr/bin/env python3
"""Seznam úkolů projektu (zdroj pravdy pro GitHub issues) + založení přes GitHub CLI.

    bash scripts/gh-setup.sh            # založí štítky a issues (potřebuje `gh auth login` s právem zápisu)
    python3 scripts/issues.py --list    # jen vypíše
Každý úkol: (oblast, milník, priorita, název, popis + kritérium hotovo). Detaily: docs/03_PLAN_PROJEKTU.md.
"""

import json
import subprocess
import sys

R = "mlnamata/hackjakbrno_2026"
LABELS = {
    "claude-1": "1f6feb", "claude-2": "8957e5", "claude-3": "bf3989", "claude-4": "d29922", "claude-pi": "3fb950",
    "human": "6e7781", "M0": "0e8a16", "M1": "1d76db", "M2": "5319e7", "M3": "b60205",
    "P0": "b60205", "P1": "fbca04", "P2": "c5def5",
}
I = [
    # --- Claude-Pi
    ("claude-pi", "M0", "P0", "[Pi] Raspberry Pi: Docker, FHIR server (IRIS/HAPI), backend, seed",
     "RASPBERRY_PI.md kroky 0–4.\n\nHotovo: `curl 127.0.0.1:8000/api/v1/health` → `fhir: ok`, seed vypsal počty, souhrn v R.U.Ch T1."),
    ("claude-pi", "M0", "P0", "[Pi] Tailscale Funnel: veřejná HTTPS URL backendu pro Vercel",
     "RASPBERRY_PI.md krok 5. Nouzově cloudflared.\n\nHotovo: `curl https://<host>.ts.net/api/v1/health` zvenku, URL v T1 a u člověka (Vercel BACKEND_URL)."),
    ("claude-pi", "M0", "P0", "[Pi] Autodeploy z main + test po rebootu",
     "RASPBERRY_PI.md kroky 7–8.\n\nHotovo: timer běží, push do pi/backend se nasadí do 1 min, po `sudo reboot` vše naběhne samo."),
    ("claude-pi", "M0", "P1", "[Pi] R.U.Ch hub na Pi (pokud tým nemá jiný)",
     "RASPBERRY_PI.md krok 6, docs/10_RUCH.md.\n\nHotovo: `/api/health` hubu zvenku, místnost založená, pozvánka u člověka."),
    # --- Claude-4
    ("claude-4", "M0", "P0", "[C4] Vercel: projekt, env, health přes produkční URL",
     "Root Directory `web`, env `BACKEND_URL`, `BACKEND_TOKEN`, `DEMO_PASSWORD` (web/.env.example), Ignored Build Step (docs/09).\n\nHotovo: `https://<projekt>.vercel.app/api/v1/health` vrací `status: ok`."),
    ("claude-4", "M0", "P0", "[C4] CI zelené a automatické zálohy backup/*",
     ".github/workflows/ci.yml a backup.yml.\n\nHotovo: CI zelené na main, ruční spuštění backup workflow vytvoří větev backup/…"),
    ("claude-4", "M1", "P0", "[C4] E2E smoke testy (Playwright)",
     "tests/e2e/README.md (4 scénáře), skill webapp-testing, `E2E_BASE_URL`.\n\nHotovo: `npx playwright test` zelené proti produkci, výsledek v T1 po každém milníku."),
    ("claude-4", "M2", "P0", "[C4] Demo scénář, demo data a záložní video",
     "docs/12_PITCH_A_DEMO.md §1–2.\n\nHotovo: scénář projde 3× za sebou, video 2–3 min uložené, checklist techniky odškrtnutý."),
    ("claude-4", "M2", "P0", "[C4] Pitch deck (4 min) a odpovědi na otázky poroty",
     "pitch/, skill frontend-slides, čísla jen se zdrojem (docs/12 §3).\n\nHotovo: deck HTML + PDF, 3 zkoušky se stopkami, Q&A list."),
    ("claude-4", "M2", "P1", "[C4] Změřit čas: papír + přepis vs. ClinicFlow",
     "ESS + antropometrie, kopírování tabulky diagnostiky, kontrola PAP.\n\nHotovo: tabulka časů v docs/12 §3, číslo do pitche."),
    ("claude-4", "M3", "P1", "[C4] Offline demo build a technika na pitch",
     "`NEXT_PUBLIC_DEMO_OFFLINE=1`, docs/14 Technika.\n\nHotovo: demo funguje bez sítě na notebooku."),
    # --- Claude-1
    ("claude-1", "M0", "P0", "[C1] Seed syntetických dat na Pi a ověření dotazů",
     "scripts/generate_synthetic.py + seed_fhir.py (hotové), spolu s Claude-Pi.\n\nHotovo: na Pi 62 pacientů, `Patient?_summary=count` sedí, ukázkové dotazy pro C2 v T1."),
    ("claude-1", "M0", "P0", "[C1] Příklady odpovědí API (shared/contracts/examples) pro web a offline režim",
     "Tvar dle docs/04 §5 (PatientRow, PatientDetail, PapSummary, ImportPreview, Report, alerts).\n\nHotovo: JSON soubory odpovídají kontraktu, C3 je používá."),
    ("claude-1", "M1", "P0", "[C1] Vzorové vstupní soubory: Nox, prismaCLOUD, AirView, REDCap, Excel",
     "data/vzory/, Nox z data/extrahovano/S001 1:1, REDCap a Excel se stejným pacientem (demo deduplikace).\n\nHotovo: soubory + popis formátů v docs/06."),
    ("claude-1", "M1", "P1", "[C1] MPI: identifikace RČ (mod 11) + jméno a datum narození",
     "docs/05 §6, app/domain/mpi.py (s C2) + testy.\n\nHotovo: párování dle RČ, záložně jméno+datum, sporné k ručnímu potvrzení."),
    ("claude-1", "M1", "P1", "[C1] Ověřit LOINC kódy (ESS, AHI, ODI, obvody) a doplnit docs/05",
     "loinc.org; kde kód není, zůstává lokální.\n\nHotovo: tabulka v docs/05 bez „ověřit“."),
    ("claude-1", "M1", "P1", "[C1] Varování a notifikace jako FHIR (Flag, Communication, DetectedIssue)",
     "docs/05 §3 a §4.4.\n\nHotovo: buildery v app/fhir/, C2 je používá."),
    ("claude-1", "M2", "P2", "[C1] Most do MDTcore (connectors/mdtcore.py)",
     "docs/07 §3.\n\nHotovo: souhrn spánku S001 odeslán do druhého FHIR endpointu, ukázka v /integrace."),
    ("claude-1", "M2", "P2", "[C1] Benchmark VoZP v analytice",
     "data/externi/vozp_agregaty.json, GET /analytics/benchmark, docs/15.\n\nHotovo: endpoint + data pro stránku /vyzkum."),
    ("claude-1", "M3", "P0", "[C1] Odevzdání: README, checklist, tag pitch",
     "docs/14_CHECKLIST.md.\n\nHotovo: odevzdáno 30 min před uzávěrkou, tag `pitch`, repo bez osobních údajů."),
    # --- Claude-2
    ("claude-2", "M0", "P0", "[C2] Kiosk relace: QR token, expirace, jednorázovost",
     "docs/04 §5.2 (POST/GET /kiosk/sessions, submit s tokenem).\n\nHotovo: testy, token po odeslání neplatí, `demo` token zůstává pro porotu."),
    ("claude-2", "M0", "P0", "[C2] Pacienti nad FHIR: seznam, detail, časová osa, observace",
     "docs/04 §5.3 (PatientRow, PatientDetail, timeline, observations, pap/nightly, pap/summary).\n\nHotovo: odpovědi dle kontraktu nad seedem na Pi, < 2 s."),
    ("claude-2", "M1", "P0", "[C2] Import Nox PG/PSG → FHIR + validace (TST vs. stadia)",
     "docs/06 §2, POST /imports (kind nox), ImportPreview, confirm → DiagnosticReport + Observation na každý řádek.\n\nHotovo: S001 import ukáže varování tst_mismatch, po potvrzení data ve FHIR s Provenance."),
    ("claude-2", "M1", "P0", "[C2] Šablony zpráv: stejná šablona, jiná data; kompletní tabulky; text/PDF/FHIR",
     "docs/03 M4, šablony pg, psg-titrace, ambulantni-kontrola-pap, zaverecna, zadost-pap.\n\nHotovo: zpráva S001 obsahuje celou tabulku respiračních událostí v neproporcionálním písmu, export text/PDF/FHIR."),
    ("claude-2", "M1", "P0", "[C2] Reports API + odeslání zprávy přes konektor NIS",
     "docs/04 §5.6 a §5.7.\n\nHotovo: finalize → Composition ve FHIR, send do nis-a i nis-b, schránky ukazují zprávu."),
    ("claude-2", "M2", "P1", "[C2] PAP import (prismaCLOUD, AirView) a souhrny: adherence, VZP kód, nároky",
     "docs/06 §3, app/domain/sleep.py (hotová logika), hPa → cm H2O.\n\nHotovo: import S002 dá adherenci ~80 %, kód 99979, nároky."),
    ("claude-2", "M2", "P0", "[C2] Pravidla varování a worklist API (/alerts)",
     "docs/05 §4.4, app/domain/alerts.py + testy.\n\nHotovo: seed vrací varování non_use (S011–S015), high_leak (S016–17), residual_ahi (S018), missing_data (S019), entitlement_due."),
    ("claude-2", "M2", "P1", "[C2] Pacientská aplikace API + notifikace o nepoužívání přístroje",
     "docs/04 §5.2 (patient-app), docs/06 §5.\n\nHotovo: S011 má notifikaci „3 noci bez přístroje“, simulovaná SMS v logu."),
    ("claude-2", "M2", "P1", "[C2] Import REDCap CSV a Excel + sjednocení přes MPI",
     "docs/06 §4, mapování YAML.\n\nHotovo: dva zdroje se stejným pacientem → jeden Patient, konflikt vyznačený."),
    ("claude-2", "M2", "P1", "[C2] Analytika: /analytics/overview a /analytics/cohort",
     "docs/04 §5.8.\n\nHotovo: KPI pro dashboard, filtr kohorty."),
    ("claude-2", "M2", "P1", "[C2] Import PDF reportu (Nox, prismaCLOUD) → FHIR: textové PDF parserem, skeny OCR/AI",
     "Konzultace chce „Report PDF → FHIR“. Textová PDF pdfplumber, skeny OCR (tesseract ces) nebo AI (AI_MODEL z env), vždy ImportPreview k potvrzení + Provenance, pacient z hlavičky přes MPI.\n\nHotovo: PDF S001 přiřazeno podle RČ, hodnoty PG k potvrzení."),
    # --- Claude-3
    ("claude-3", "M0", "P0", "[C3] shadcn, layout aplikace, přihlášení personálu",
     "skills nextjs-shadcn, frontend-design; demo heslo (DEMO_PASSWORD) přes proxy.ts.\n\nHotovo: navigace (Dashboard, Pacienti, Import, Integrace, Výzkum), přihlášení funguje na Vercelu."),
    ("claude-3", "M0", "P0", "[C3] Tablet ESS: krokovaně, antropometrie, QR token, výsledek",
     "docs/03 M1.1–M1.6, /dotaznik/[token], dotyk ≥ 48 px, Ø věk pacientů 60 let.\n\nHotovo: vyplnění < 90 s, data ve FHIR, offline fronta."),
    ("claude-3", "M1", "P0", "[C3] Dashboard: KPI, worklist varování, seznam pacientů",
     "docs/04 §5.3–5.4, §6.\n\nHotovo: worklist seřazený podle závažnosti, filtr, proklik na detail."),
    ("claude-3", "M1", "P0", "[C3] Detail pacienta: časová osa a grafy efektivity léčby",
     "AHI před/po, ESS v čase, heatmapa užívání, únik, tlak, BMI (skill dataviz u člověka).\n\nHotovo: S001 a S002 vypadají přesvědčivě, pseudonym v hlavičce."),
    ("claude-3", "M1", "P0", "[C3] Kontrola importu: nahrání souboru, náhled tabulek, varování, potvrzení",
     "docs/04 §5.5.\n\nHotovo: import Nox S001 s varováním TST, potvrzení lékařem."),
    ("claude-3", "M1", "P0", "[C3] Editor zprávy: sekce, AI odlišené, kopírovat do AMIS, odeslat do NIS",
     "docs/04 §5.6.\n\nHotovo: zpráva S001 s tabulkou, tlačítko Kopírovat (text_mono), Odeslat."),
    ("claude-3", "M1", "P0", "[C3] Stránka Integrace: přepínač NIS-A/NIS-B, dvě schránky vedle sebe",
     "docs/04 §5.7, docs/06 §1.\n\nHotovo: jedním klikem přepnout a odeslat, vidět HL7 v2 i FHIR."),
    ("claude-3", "M2", "P1", "[C3] Pacientská aplikace (PWA): terapie, upozornění, ESS před kontrolou",
     "/aplikace/[token], docs/04 §5.2.\n\nHotovo: S011 vidí upozornění, instalovatelná PWA."),
    ("claude-3", "M2", "P1", "[C3] Kiosk pro sestru (QR) a živé demo ESS s porotou",
     "/kiosk, QR na slidu, živý počet odpovědí v dashboardu.\n\nHotovo: odpověď z telefonu je v dashboardu do 20 s."),
    ("claude-3", "M2", "P2", "[C3] Výzkum: kohorty, benchmark VoZP, export",
     "/vyzkum, docs/15.\n\nHotovo: graf vaše centrum vs. VoZP."),
    ("claude-3", "M3", "P0", "[C3] UX polish, přístupnost a offline režim",
     "skills web-design-guidelines, a11y; NEXT_PUBLIC_DEMO_OFFLINE.\n\nHotovo: audit bez kritických chyb, demo bez sítě."),
    # --- vylepšení vybraná týmem 27. 11. (docs/16)
    ("claude-2", "M2", "P1", "[C2+C3] Telemetrická kontrola 25268 na klik",
     "A1, docs/05 §4.9, GET /telemetry/eligible + POST /telemetry/{id}/record; podmínky 25268 ověřit.\n\nHotovo: kandidáti v dashboardu, záznam ve FHIR."),
    ("claude-2", "M2", "P1", "[C2+C3] Prvních 30 dní terapie: přísnější varování a filtr „nováčci“",
     "A2, docs/05 §4.10.\n\nHotovo: S001 mezi nováčky, varování po 2 špatných nocích."),
    ("claude-2", "M2", "P1", "[C2+C3] Počítadlo ušetřeného času v dashboardu",
     "A4, docs/05 §4.8, GET /analytics/time-saved.\n\nHotovo: po ESS na tabletu +5 min."),
    ("claude-1", "M2", "P1", "[C1+C2] IRIS Vector Search: podobní pacienti a hledání ve zprávách (cena InterSystems)",
     "B2, Gemini embeddingy (AI_EMBED_MODEL), IRIS SQL VECTOR, GET /search/similar, /search/reports.\n\nHotovo: dotaz najde zprávy S016/S017."),
    # --- člověk
    ("human", "M0", "P0", "[H] Doplnit harmonogram, kritéria a odpovědi z konzultace",
     "docs/14_CHECKLIST.md (časy, formát odevzdání, délka pitche), docs/00_ZADANI.md §4 (otázky na MVDr. Pavlackou)."),
    ("human", "M1", "P1", "[H] InterSystems Challenge: zjistit podmínky a přihlásit se + dodat Gemini klíč",
     "Podmínky ceny do docs/14; Gemini klíč a model ID předat Claude-Pi do pi/deploy/.env (nikdy do gitu)."),
]


def main() -> int:
    if "--list" in sys.argv:
        for area, ms, pr, title, _ in I:
            print(f"{area:9} {ms} {pr}  {title}")
        print(f"\n{len(I)} úkolů")
        return 0
    if "--json" in sys.argv:
        print(json.dumps([{"labels": [a, m, p], "title": t, "body": b} for a, m, p, t, b in I], ensure_ascii=False))
        return 0
    for name, color in LABELS.items():
        subprocess.run(["gh", "label", "create", name, "--color", color, "--force", "-R", R], check=True)
    existing = subprocess.run(["gh", "issue", "list", "-R", R, "--state", "all", "--limit", "500", "--json", "title",
                               "-q", ".[].title"], capture_output=True, text=True, check=True).stdout.splitlines()
    for area, ms, pr, title, body in I:
        if title in existing:
            print(f"= {title}")
            continue
        subprocess.run(["gh", "issue", "create", "-R", R, "--title", title, "--body",
                        body + "\n\nOblast a pravidla: AGENTS.md · plán: docs/03_PLAN_PROJEKTU.md",
                        "--label", ",".join([area, ms, pr])], check=True)
        print(f"+ {title}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
