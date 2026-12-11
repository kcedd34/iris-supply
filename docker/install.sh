#!/bin/bash
# Build-time installation: starts the instance once, loads and compiles RushDesk, runs the installer, stops the instance.
set -euo pipefail
iris start IRIS quietly
LOG=$(mktemp)
iris session IRIS -U SC <<'OBJECTSCRIPT' 2>&1 | tee "$LOG"
// The data model objects must exist before the cubes that read them can compile.
set sc=$system.OBJ.Load("/opt/rushdesk/src/RushDesk/Install/Model.cls","ck")
set sc=##class(RushDesk.Install.Model).Run()
set sc=$system.OBJ.LoadDir("/opt/rushdesk/src/RushDesk","ck",.errors,1)
if $system.Status.IsError(sc) write "[rushdesk] FAILED to compile: ",$system.Status.GetErrorText(sc),!
set sc=##class(RushDesk.Install.Run).Run()
if $system.Status.IsOK(sc) write "[rushdesk] INSTALLED",!
halt
OBJECTSCRIPT
iris stop IRIS quietly
grep -q "\[rushdesk\] INSTALLED" "$LOG" || { echo "RushDesk installation did not complete" >&2; exit 1; }
if grep -q -E "\[rushdesk\] FAILED|^ERROR|ERROR #" "$LOG"; then echo "RushDesk installation reported errors" >&2; exit 1; fi
