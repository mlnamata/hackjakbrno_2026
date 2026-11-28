#!/usr/bin/env bash
# Autodeploy z main (spouští systemd timer každou minutu). Backend se přestaví jen při změně pi/backend/.
set -euo pipefail
REPO="${REPO:-$HOME/hackjakbrno_2026}"
cd "$REPO"
LOG="$REPO/pi/deploy/deploy.log"
# Pojistka před pitchem: touch pi/deploy/FREEZE pozastaví autodeploy bez nutnosti sudo systemctl stop
[ -f "$REPO/pi/deploy/FREEZE" ] && exit 0
git fetch -q origin main
LOCAL=$(git rev-parse HEAD); REMOTE=$(git rev-parse origin/main)
[ "$LOCAL" = "$REMOTE" ] && exit 0
if ! git merge --ff-only -q origin/main; then
  echo "$(date -Is) CHYBA: fast-forward nejde (lokální commity/změny na Pi). Vyřeš ručně." | tee -a "$LOG"; exit 1
fi
CHANGED=$(git diff --name-only "$LOCAL" "$REMOTE")
echo "$(date -Is) pull ${LOCAL:0:7} -> ${REMOTE:0:7}" >> "$LOG"
if grep -q '^pi/backend/' <<<"$CHANGED"; then
  if docker compose -f pi/deploy/docker-compose.yml up -d --build backend >> "$LOG" 2>&1; then
    sleep 3
    if curl -fsS --max-time 5 http://127.0.0.1:8000/api/v1/health >/dev/null 2>&1; then
      echo "$(date -Is) backend přestaven a health OK" >> "$LOG"
    else
      echo "$(date -Is) VAROVÁNÍ: backend přestaven, ale /api/v1/health neodpovídá!" >> "$LOG"
    fi
  else
    echo "$(date -Is) CHYBA: docker compose build backend selhal (${REMOTE:0:7})!" >> "$LOG"
    exit 1
  fi
fi
if grep -qE '^pi/deploy/(docker-compose.yml|iris/)' <<<"$CHANGED"; then
  echo "$(date -Is) POZOR: změna infrastruktury (compose/iris) – nasazuje Claude-Pi ručně" >> "$LOG"
fi
