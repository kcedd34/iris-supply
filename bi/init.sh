#!/usr/bin/env bash
# First start: create the Superset metadata, an admin user, the IRIS connection, the datasets, charts and the dashboard.
set -euo pipefail
superset db upgrade
superset fab create-admin --username "${SUPERSET_ADMIN:-admin}" --firstname RushDesk --lastname Reports \
  --email reports@example.com --password "${SUPERSET_ADMIN_PASSWORD:-admin}" || true
superset init
python /app/rushdesk/provision.py
if [ "${SUPERSET_PUBLIC_DEMO:-0}" = "1" ]; then
  python /app/rushdesk/public_demo.py
fi
exec /usr/bin/run-server.sh
