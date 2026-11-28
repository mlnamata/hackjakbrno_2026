---
name: web-design-guidelines
description: Review UI code for Web Interface Guidelines compliance. Use when asked to "review my UI", "check accessibility", "audit design", "review UX", or "check my site against best practices".
metadata:
  author: vercel
  version: "1.0.0"
  argument-hint: <file-or-pattern>
---

> **V ClinicFlow (čti první, má přednost před textem skillu níže):**
>
> - Frontend je `web/` (Next.js 16 App Router, React 19, Tailwind 4, npm, ikony `lucide-react`), nasazený na Vercel z `main`. Před psaním kódu si přečti `web/AGENTS.md` (Next 16 má breaking changes). CLI pouštěj z `web/` nebo s `--cwd web`.
> - Backend volej jen přes `/api/*` (route handler `web/src/app/api/[...path]/route.ts` přidá token). V prohlížeči nesmí být žádný klíč. Kontrakty jsou v `docs/04_ARCHITEKTURA.md` §5 a `shared/contracts/`.
> - Tablet (dotazník): dotykové prvky ≥ 48 px, velké písmo, čeština, funguje od 360 px. Nikde jméno ani RČ, jen pseudonym (`S001 · žena · 72 let`). AI text je vizuálně odlišený a do záznamu jde až po potvrzení lékařem.
> - Barvy: závažnost (OSA lehká/střední/těžká), adherence (OK/riziko/nedostatečná) a AI mají oddělené barevné systémy. Barvu vždy počítá kód, ne LLM.
>
> Převzato z [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) (commit `063bee9`, MIT, viz `../LICENSE-vercel-agent-skills`). Text skillu níže je beze změny.

# Web Interface Guidelines

Review files for compliance with Web Interface Guidelines.

## How It Works

1. Fetch the latest guidelines from the source URL below
2. Read the specified files (or prompt user for files/pattern)
3. Check against all rules in the fetched guidelines
4. Output findings in the terse `file:line` format

## Guidelines Source

Fetch fresh guidelines before each review:

```
https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
```

Use WebFetch to retrieve the latest rules. The fetched content contains all the rules and output format instructions.

## Usage

When a user provides a file or pattern argument:
1. Fetch guidelines from the source URL above
2. Read the specified files
3. Apply all rules from the fetched guidelines
4. Output findings using the format specified in the guidelines

If no files specified, ask the user which files to review.
