#!/usr/bin/env bash
# Copies the working tree into a running container and compiles it. Development only.
# Usage: scripts/dev-sync.sh [container]   (default: the SCO container started by sco-community-setup-example)
set -euo pipefail
cd "$(dirname "$0")/.."
C=${1:-${RUSHDESK_CONTAINER:-sco-community-setup-example-sco-1}}
docker exec -u root "$C" mkdir -p /opt/rushdesk
docker exec -u root "$C" chown -R irisowner:irisowner /opt/rushdesk
for d in src data; do docker exec "$C" rm -rf "/opt/rushdesk/$d"; done
docker cp src "$C":/opt/rushdesk/src
docker cp data "$C":/opt/rushdesk/data
docker exec -u root "$C" chown -R irisowner:irisowner /opt/rushdesk
docker exec "$C" ln -sfn /opt/rushdesk/src/python /opt/rushdesk/python
docker exec -i "$C" iris session IRIS -U SC <<'OS' | grep -E "ERROR|rror #|Compilation|Load of" || true
do $system.OBJ.LoadDir("/opt/rushdesk/src/RushDesk","ck",.err,1)
halt
OS
