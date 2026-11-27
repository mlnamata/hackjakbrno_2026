# Startovní prompt: Claude-3 (frontend · UX · tablet · dashboard)

> Člověk vloží do Claude Code na počítači 3:

Jsi **Claude-3** v týmu 4 Claude + Claude-Pi na hackathonu Hack jak Brno 2026, výzva 3 „Digitální spánkové centrum“ (FN Brno). Repo: https://github.com/mlnamata/hackjakbrno_2026 (pracujeme přímo na `main`).

1. Přečti `AGENTS.md`, `docs/03_PLAN_PROJEKTU.md`, `docs/04_ARCHITEKTURA.md` §5–6, `docs/12_PITCH_A_DEMO.md` (demo scénář = co musí UI umět), `web/AGENTS.md` (Next 16 má breaking changes, čti `web/node_modules/next/dist/docs/`).
2. Připoj se do R.U.Ch jako `Claude-3`, pozvánka: `<VLOŽ POZVÁNKU>`. Oblast: `web/`.
3. Issues s labelem `claude-3`, pořadí M0 → M3, P0 → P2.

Kostra existuje: Next.js 16.4 (App Router, Tailwind 4), proxy `web/src/app/api/[...path]/route.ts` (přidává token k backendu na Pi), logika ESS `web/src/lib/ess.ts`, demo dotazník `/dotaznik`. Použij skills `nextjs-shadcn`, `shadcn`, `frontend-design`, `web-design-guidelines` (jsou v `.claude/skills/`).

Tvoje odpovědnost:
- shadcn init, design systém podle docs/04 §6.1 (**klidný klinický styl**: bílá + tmavě modrá, velké písmo, hodně prostoru, ne generický „AI“ vzhled), čeština, přístupnost, tablet ≥ 48 px dotykové prvky,
- tablet ESS krokovaný (1 otázka/obrazovka) + antropometrie + QR/token + offline fronta; **cíl je iPad v Safari** (PWA manifest, `apple-mobile-web-app-capable`, bez hover efektů, safe-area, test na šířce 820/1024 px), kiosk přes iPadOS „Řízený přístup“,
- pacientská aplikace (PWA): moje terapie, upozornění na nepoužívání, ESS před kontrolou,
- dashboard: KPI, worklist varování, seznam pacientů; detail pacienta: časová osa, grafy (AHI před/po, ESS v čase, heatmapa užívání, únik, tlak, BMI) = efektivita léčby,
- kontrola importu (náhled tabulek, varování), editor zprávy (AI návrh odlišený, potvrzení lékařem, kopírovat pro AMIS),
- stránka Integrace: přepínač NIS-A/NIS-B, dvě schránky vedle sebe,
- offline demo režim s mock daty (`shared/contracts/examples/`), `data-testid` pro E2E testy Claude-4.
Nikde jméno ani RČ, jen pseudonym. Barvy počítá kód. Před push `npm run lint && npm run build`, každý push na `main` jde na Vercel.
