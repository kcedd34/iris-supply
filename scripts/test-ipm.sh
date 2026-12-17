#!/usr/bin/env bash
# Proves the IPM package installs on a clean SCO instance: starts a bare SCO container, installs the IPM client,
# loads this repository as a module and checks the API. Needs internet access (for the IPM client).
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE=${SCO_IMAGE:-containers.intersystems.com/intersystems/supplychainorchestrator-community:2026.1-1.7.3}
NAME=rushdesk-ipm-test
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -v "$PWD":/repo:ro "$IMAGE" >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
echo "waiting for IRIS..."
until docker exec "$NAME" iris session IRIS -U SC 'halt' >/dev/null 2>&1; do sleep 3; done
sleep 25
# The client goes into %SYS, which makes the zpm command available in every namespace, including SC.
docker exec -i "$NAME" iris session IRIS -U %SYS <<'OS'
set r=##class(%Net.HttpRequest).%New()
set r.Server="pm.community.intersystems.com"
set r.SSLConfiguration="ISC.FeatureTracker.SSL.Config"
do r.Get("/packages/zpm/latest/installer")
do $system.OBJ.LoadStream(r.HttpResponse.Data,"c")
halt
OS
docker exec -u root "$NAME" sh -c 'mkdir -p /tmp/module && cp -r /repo/. /tmp/module/ && chown -R irisowner:irisowner /tmp/module'
docker exec -i "$NAME" iris session IRIS -U SC <<'OS'
zpm "enable -map -globally"
zpm "load /tmp/module/ -v"
halt
OS
for i in $(seq 1 20); do
  # The API asks for a sign-in: take a token as the demo manager, then call the next-lot API with it.
  out=$(docker exec "$NAME" sh -c 'T=$(curl -sf -X POST -H "Content-Type: application/json" -d "{\"username\":\"demo\",\"password\":\"demo\"}" http://localhost:52773/api/rushdesk/v1/auth/login | sed -n "s/.*\"token\":\"\([^\"]*\)\".*/\1/p"); curl -sf -H "Authorization: Bearer $T" http://localhost:52773/api/rushdesk/v1/items/PART003/next-lot' || true)
  echo "$out" | grep -q LOT-111F92EF && { echo "IPM install verified: next lot is LOT-111F92EF"; exit 0; }
  sleep 3
done
echo "IPM install did not produce a working API" >&2
exit 1
