#!/usr/bin/env bash
# Rychlý přehled stavu Pi. Spusť z kořene repa: bash pi/deploy/status.sh
cd "${REPO:-$HOME/hackjakbrno_2026}"
echo "== model / teplota / RAM / disk"; cat /proc/device-tree/model 2>/dev/null; echo
command -v vcgencmd >/dev/null && vcgencmd measure_temp && vcgencmd get_throttled
free -h | head -2; df -h / | tail -1
echo "== git"; git log --oneline -1; git status --short | head
echo "== kontejnery"; docker compose -f pi/deploy/docker-compose.yml ps
echo "== backend health"; curl -s --max-time 5 http://127.0.0.1:8000/api/v1/health; echo
echo "== tunel"; tailscale funnel status 2>/dev/null | head -20
echo "== poslední deploye"; tail -5 pi/deploy/deploy.log 2>/dev/null
