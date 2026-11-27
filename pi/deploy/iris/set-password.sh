#!/usr/bin/env bash
# Změní heslo SuperUser v běžícím IRIS na IRIS_PASSWORD z pi/deploy/.env. Spusť z kořene repa.
set -euo pipefail
source pi/deploy/.env
[ -n "${IRIS_PASSWORD:-}" ] || { echo "Chybí IRIS_PASSWORD v pi/deploy/.env"; exit 1; }
docker compose -f pi/deploy/docker-compose.yml exec -T iris iris session IRIS -U %SYS <<SCRIPT
 set p("Password")="${IRIS_PASSWORD}"
 write "SuperUser: ",##class(Security.Users).Modify("SuperUser",.p),!
 write "_SYSTEM: ",##class(Security.Users).Modify("_SYSTEM",.p),!
 write "Admin: ",##class(Security.Users).Modify("Admin",.p),!
 halt
SCRIPT
echo "Hotovo (1 = OK). Teď nastav FHIR_PASSWORD=\$IRIS_PASSWORD v pi/deploy/.env a restartuj backend."
