# 11 · Skills: co máme a kdy co použít

Skills v `.claude/skills/` jsou **součástí repa**, takže je mají všechny 4 Claude účty i Claude-Pi automaticky. Převzaté skills mají na začátku blok „V ClinicFlow“ s pravidly projektu (má přednost před textem skillu) a licenci (MIT/Apache 2.0) ve `.claude/skills/LICENSE-*`.

## Ve repu (pro všechny)

| Skill | Kdo | Kdy |
|---|---|---|
| `ruch` | všichni | připojení do R.U.Ch, koordinace (povinné) |
| `iris-fhir`, `iris-environment`, `iris-sql-python` | C1, C2, Pi | FHIR na IRIS, kontejner IRIS, IRIS SQL (zdroj: FHIR-AI-Hackathon-Kit, MIT) |
| `nextjs-shadcn`, `shadcn` | C3 | komponenty a design systém |
| `next-best-practices`, `vercel-react-best-practices`, `vercel-composition-patterns` | C3 | Next 16, RSC, výkon, skládání komponent |
| `frontend-design`, `frontend-ui-engineering`, `web-design-guidelines` | C3, C4 | vizuální směr, přístupnost, audit UI |
| `performance-optimization` | C2, C3 | výkon na Pi a na Vercelu |
| `webapp-testing` | C4 | Playwright E2E, screenshoty |
| `frontend-slides`, `presentation-design` | C4 | HTML pitch deck, struktura prezentace |

## Na účtu člověka (claude.ai pluginy, mají je jen jeho session)

| Skill | Použití |
|---|---|
| `anthropic-skills:pptx` | když porota chce PowerPoint (export decku) |
| `anthropic-skills:pdf`, `docx`, `xlsx` | PDF zprávy, Excel vzory pro import |
| `dataviz` | grafy dashboardu (barvy, typy grafů, přístupnost) |
| `design:accessibility-review`, `a11y-enforcer` | WCAG kontrola tabletu (pacienti Ø 60 let) |
| `design:ux-copy` | texty tlačítek a chyb v češtině |
| `code-review`, `security-review` | kontrola před freeze |
| `claude-api` | jen pokud by tým místo Gemini použil Claude API |

## Doporučené externí (volitelně doinstalovat)

- **graphify** (`uv tool install graphifyy`): graf kódu pro orientaci (používá ho MDTcore). Pro náš malý projekt nepovinné.
- **Axe MCP** pro automatický audit přístupnosti (plugin `axe-accessibility`).
