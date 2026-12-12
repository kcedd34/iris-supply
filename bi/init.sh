#!/usr/bin/env bash
# First start: create the Superset metadata, an admin user, the IRIS connection, the datasets, charts and the dashboard.
set -euo pipefail
superset db upgrade
superset fab create-admin --username "${SUPERSET_ADMIN:-admin}" --firstname RushDesk --lastname Reports \
  --email reports@example.com --password "${SUPERSET_ADMIN_PASSWORD:-admin}" || true
superset init
python /app/rushdesk/provision.py
if [ "${SUPERSET_PUBLIC_DEMO:-0}" = "1" ]; then
  # Read-only demo: let the Public role read every dataset so the dashboard renders without a login.
  superset shell <<'PY' || true
from superset import security_manager as sm
role = sm.find_role("Public")
perm = sm.find_permission_view_menu("all_datasource_access", "all_datasource_access")
if role and perm and perm not in role.permissions:
    sm.add_permission_role(role, perm)
    print("Public role can read all datasets")
PY
fi
exec /usr/bin/run-server.sh
