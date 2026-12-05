#!/usr/bin/env bash
# Regenerates the post's media from real commands. Needs: tested-tools/venv (pyte, Pillow), ffmpeg, bicep on PATH via ../../bin.
set -euo pipefail
cd "$(dirname "$0")/.."
HERE="$PWD"; REPO="$(cd ../.. && pwd)"; OUT="$REPO/site/public/media/azure-budget-bicep"
PY="${PY:-$HERE/../venv/bin/python}"
mkdir -p "$OUT" work
# run in a short scratch path so the file paths Bicep prints fit on one terminal line
M=/tmp/budget-demo; rm -rf "$M"; mkdir -p "$M"
cp broken/bad-enums.bicep "$M"/
cp fix/main.bicep "$M"/fixed.bicep; sed "s#'./main.bicep'#'./fixed.bicep'#" fix/bad.bicepparam > "$M"/fixed-bad.bicepparam
spec() { # spec <name> <rows> <cmd>...
  local name="$1" rows="$2"; shift 2
  python3 - "$name" "$rows" "$@" > "$HERE/work/spec-$name.json" <<PYEOF
import json,sys
name, rows, *cmds = sys.argv[1:]
print(json.dumps({"out": "$OUT/"+name, "title": "Bicep CLI 0.49.2", "cwd": "$M", "path_prepend": ["$HERE/../bin"], "cols": 112, "rows": int(rows), "commands": cmds, "hold": 4.0}))
PYEOF
  "$PY" "$REPO/site/scripts/media/termdemo.py" "$HERE/work/spec-$name.json"
}
spec demo 22 "grep -n -E \"timeGrain|operator\" bad-enums.bicep" "bicep build bad-enums.bicep" "grep -E \"timeGrain|operator|threshold\" fixed-bad.bicepparam" "bicep build-params fixed-bad.bicepparam --stdout > /dev/null"
"$PY" "$REPO/site/scripts/media/cover.py" "$OUT/cover.png" "Azure budget in Bicep: bad values that compile" 'Azure cost alerts as code' \
  "$ bicep build bad-enums.bicep" "+[exit 0]   (timeGrain: 'Weekly')" "$ bicep build-params fixed-bad.bicepparam" "!Error BCP033: ... 'Weekly'" '![exit 1]'
# budget-checks.svg is hand-written (see the file); edit it directly.
