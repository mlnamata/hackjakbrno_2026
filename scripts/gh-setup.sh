#!/usr/bin/env bash
# Založí štítky a všechny issues projektu přes GitHub CLI (idempotentně: existující přeskočí).
# Potřeba: gh (https://cli.github.com), `gh auth login` účtem s právem zápisu do mlnamata/hackjakbrno_2026.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v gh >/dev/null || { echo "Nainstaluj GitHub CLI: https://cli.github.com (macOS: brew install gh)"; exit 1; }
gh auth status >/dev/null 2>&1 || gh auth login
python3 scripts/issues.py
echo "Hotovo: https://github.com/mlnamata/hackjakbrno_2026/issues"
