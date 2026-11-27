#!/usr/bin/env bash
# Ruční záloha aktuálního main do větve backup/manual-YYYYMMDD-HHMM (před riskantní změnou, před pitchem).
set -euo pipefail
git fetch -q origin main
NAME="backup/manual-$(date +%Y%m%d-%H%M)"
git push origin "origin/main:refs/heads/$NAME"
echo "Záloha: $NAME"
