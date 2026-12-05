#!/usr/bin/env bash
# Regenerates the post's media from real commands. Needs: tested-tools/venv (pyte, Pillow), ffmpeg, kubeconform on PATH via ../../bin.
set -euo pipefail
cd "$(dirname "$0")/.."
HERE="$PWD"; REPO="$(cd ../.. && pwd)"; OUT="$REPO/site/public/media/kubeconform-typo-passes"
PY="${PY:-$HERE/../venv/bin/python}"
mkdir -p "$OUT"
spec() { # spec <name> <rows> <cmd>...
  local name="$1" rows="$2"; shift 2
  python3 - "$name" "$rows" "$@" > "$HERE/work/spec-$name.json" <<PYEOF
import json,sys
name, rows, *cmds = sys.argv[1:]
print(json.dumps({"out": "$OUT/"+name, "title": "kubeconform v0.8.0", "cwd": "$HERE/manifests", "path_prepend": ["$HERE/../bin"], "cols": 96, "rows": int(rows), "commands": cmds, "hold": 3.5}))
PYEOF
  "$PY" "$REPO/site/scripts/media/termdemo.py" "$HERE/work/spec-$name.json"
}
mkdir -p work
spec demo 17 "grep -n replica typo-field.yaml" "kubeconform typo-field.yaml" "kubeconform -strict typo-field.yaml"
spec demo-skip 15 "grep -n '^kind' typo-kind.yaml" "kubeconform typo-kind.yaml" "kubeconform -ignore-missing-schemas -summary typo-kind.yaml"
"$PY" "$REPO/site/scripts/media/cover.py" "$OUT/cover.png" "A typo'd field passes kubeconform with exit 0" 'Kubernetes manifests in CI' \
  '$ kubeconform typo-field.yaml' '+[exit 0]   (field "replica", not "replicas")' '$ kubeconform -strict typo-field.yaml' "!additional properties 'replica' not allowed" '![exit 1]'
# schema-flow.svg is hand-written (see the file); edit it directly.
