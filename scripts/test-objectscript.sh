#!/usr/bin/env bash
# Runs the ObjectScript unit tests inside the running application container and prints the summary.
# Usage: scripts/test-objectscript.sh [container]
set -euo pipefail
cd "$(dirname "$0")/.."
C=${1:-${RUSHDESK_CONTAINER:-rushdesk-sco-1}}
docker exec -u root "$C" rm -rf /opt/rushdesk/tests
docker cp tests "$C":/opt/rushdesk/tests
docker exec -u root "$C" chown -R irisowner:irisowner /opt/rushdesk/tests
OUT=$(docker exec -i "$C" iris session IRIS -U SC <<'OS'
do $system.OBJ.LoadDir("/opt/rushdesk/tests/objectscript","ck",.errs,1)
set ^UnitTestRoot="/opt/rushdesk/tests/objectscript"
do ##class(%UnitTest.Manager).RunTest("RushDesk/Test","/nodelete/noload")
halt
OS
)
echo "$OUT" | grep -E "(failed|FAILED|Failed|rror)" | head -40
echo "$OUT" | grep -E "^ +RushDesk.Test.[A-Za-z]+ (passed|failed)"
echo "$OUT" | grep -q "All PASSED" && echo "ObjectScript tests: all passed" || { echo "ObjectScript tests: FAILURES"; exit 1; }
