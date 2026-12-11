#!/usr/bin/env bash
# Builds the user interface and copies it to ui/, the prebuilt copy the IPM package ships (no Node needed to install).
set -euo pipefail
cd "$(dirname "$0")/../frontend"
npm ci --no-audit --no-fund
npm run build
rm -rf ../ui && mkdir -p ../ui && cp -r dist/* ../ui/
echo "ui/ updated"
