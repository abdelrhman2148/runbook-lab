#!/usr/bin/env bash
# Regenerates the post's media from real commands. Run ../run.sh first (it builds work/).
# Needs: tested-tools/venv (pyte, Pillow), ffmpeg, actionlint in ../../bin.
set -euo pipefail
cd "$(dirname "$0")/.."
HERE="$PWD"; REPO="$(cd ../.. && pwd)"; OUT="$REPO/site/public/media/reusable-workflow-secrets"
PY="${PY:-$HERE/../venv/bin/python}"
mkdir -p "$OUT" "$HERE/work"
spec() { # spec <name> <rows> <cmd>...
  local name="$1" rows="$2"; shift 2
  python3 - "$name" "$rows" "$@" > "$HERE/work/spec-$name.json" <<PYEOF
import json,sys
name, rows, *cmds = sys.argv[1:]
print(json.dumps({"out": "$OUT/"+name, "title": "actionlint 1.7.12", "cwd": "$HERE/work", "path_prepend": ["$HERE/../bin"], "cols": 100, "rows": int(rows), "commands": cmds, "hold": 3.5}))
PYEOF
  "$PY" "$REPO/site/scripts/media/termdemo.py" "$HERE/work/spec-$name.json"
}
spec demo 24 \
  "grep -n -B1 -A1 'DEPLOY_TOKEN:\$' 1-missing/.github/workflows/deploy.yml" \
  "actionlint -no-color 1-missing/.github/workflows/release.yml" \
  "sed -n 2,5p 4-no-secrets-block/.github/workflows/deploy.yml" \
  "actionlint -no-color 4-no-secrets-block/.github/workflows/release.yml"
"$PY" "$REPO/site/scripts/media/cover.py" "$OUT/cover.png" "A reusable workflow got no secret, and actionlint said nothing" 'GitHub Actions reusable workflows' \
  '$ actionlint     # callee declares secrets:' '!secret "DEPLOY_TOKEN" is required ...' '![exit 1]' '$ actionlint     # callee has no secrets: block' '+[exit 0]'
# secret-flow.svg is hand-written (see the file); edit it directly.
