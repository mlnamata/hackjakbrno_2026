#!/usr/bin/env bash
# Instalace systemd jednotek. Použití (z kořene repa):
#   sudo bash pi/deploy/systemd/install.sh autodeploy
#   sudo bash pi/deploy/systemd/install.sh ruch https://somnoflow-pi.TAILNET.ts.net:8443
set -euo pipefail
U="${SUDO_USER:-$USER}"; H=$(getent passwd "$U" | cut -d: -f6); R="$H/hackjakbrno_2026"
D="$(cd "$(dirname "$0")" && pwd)"
sub() { sed -e "s#__USER__#$U#g" -e "s#__HOME__#$H#g" -e "s#__REPO__#$R#g" -e "s#__RUCH_URL__#${2:-}#g" "$1"; }
case "${1:-}" in
  autodeploy)
    sub "$D/somnoflow-autodeploy.service" > /etc/systemd/system/somnoflow-autodeploy.service
    cp "$D/somnoflow-autodeploy.timer" /etc/systemd/system/
    systemctl daemon-reload && systemctl enable --now somnoflow-autodeploy.timer
    systemctl list-timers somnoflow-autodeploy.timer --no-pager ;;
  ruch)
    [ -n "${2:-}" ] || { echo "Zadej veřejnou URL hubu (např. https://somnoflow-pi.TAILNET.ts.net:8443)"; exit 1; }
    mkdir -p "$H/.ruch" && chown "$U" "$H/.ruch"
    sub "$D/ruch-hub.service" "$2" > /etc/systemd/system/ruch-hub.service
    systemctl daemon-reload && systemctl enable --now ruch-hub.service
    sleep 3; systemctl status ruch-hub.service --no-pager | head -12 ;;
  *) echo "Použití: install.sh autodeploy | ruch <URL>"; exit 1 ;;
esac
