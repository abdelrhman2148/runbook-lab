#!/usr/bin/env bash
# Regenerates the post's media from real commands. Needs: tested-tools/venv (pyte, Pillow), ffmpeg, helm and kubeconform via ../../bin.
set -euo pipefail
cd "$(dirname "$0")/.."
HERE="$PWD"; REPO="$(cd ../.. && pwd)"; OUT="$REPO/site/public/media/helm-values-schema"
PY="${PY:-$HERE/../venv/bin/python}"
mkdir -p "$OUT" work
export HELM_CACHE_HOME="$HERE/work/helm-cache" HELM_CONFIG_HOME="$HERE/work/helm-config" HELM_DATA_HOME="$HERE/work/helm-data"
spec() { # spec <name> <title> <rows> <cmd>...
  local name="$1" title="$2" rows="$3"; shift 3
  python3 - "$name" "$title" "$rows" "$@" > "$HERE/work/spec-$name.json" <<PYEOF
import json,sys
name, title, rows, *cmds = sys.argv[1:]
print(json.dumps({"out": "$OUT/"+name, "title": title, "cwd": "$HERE/charts", "path_prepend": ["$HERE/../bin"], "cols": 100, "rows": int(rows), "commands": cmds, "hold": 3.5}))
PYEOF
  "$PY" "$REPO/site/scripts/media/termdemo.py" "$HERE/work/spec-$name.json"
}
spec demo "helm v4.3.3" 22 "helm lint webapp --quiet" "helm template r webapp --set replicaCount=0" "helm template r webapp --set replicaCout=5 | grep replicas" "helm template r webapp-strict --set replicaCout=5"
spec demo-subchart "helm v4.3.3" 18 "helm template r webapp --set cache.maxMemoryMb=8" "helm template r webapp --set cache.enabled=false --set cache.maxMemoryMb=8 | grep kind:"
"$PY" "$REPO/site/scripts/media/cover.py" "$OUT/cover.png" "helm values.schema.json: what it catches and what it lets through" 'Helm charts in CI' \
  '$ helm template r webapp --set replicaCount=0' "!- at '/replicaCount': minimum: got 0, want 1" '![exit 1]' '$ helm template r webapp --set replicaCout=5' '+[exit 0]   (typo accepted, replicas: 2)'
# values-to-kubeconform.svg is hand-written; edit it directly.
