#!/bin/bash
# Runs once IRIS is up. Optional: SCO_ADMIN_PASSWORD replaces the default password of the SCO administrator accounts.
if [ -n "${SCO_ADMIN_PASSWORD:-}" ]; then
  iris session IRIS -U %SYS '##class(RushDesk.Install.Security).FromEnvironment()' > /dev/null 2>&1 || true
fi
exit 0
