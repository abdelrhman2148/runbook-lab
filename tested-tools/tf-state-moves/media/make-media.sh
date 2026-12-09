#!/usr/bin/env bash
# Regenerates the post's terminal clip and cover from real commands. Needs: run.sh run first (uses work-base),
# tested-tools/venv (pyte, Pillow), ffmpeg, terraform on PATH via ../../bin.
set -euo pipefail
cd "$(dirname "$0")/.."
HERE="$PWD"; REPO="$(cd ../.. && pwd)"; OUT="$REPO/site/public/media/terraform-removed-import"
PY="${PY:-$HERE/../venv/bin/python}"
mkdir -p "$OUT" work
[ -d work-base ] || { echo "run ./run.sh first"; exit 1; }
# scratch copy of the applied baseline, with the legacy resource block deleted from main.tf
M=/tmp/tf-removed-demo; rm -rf "$M"; cp -r work-base "$M"; cp delete/main.tf "$M"/main.tf
cp removed-default.tf "$M"/removed.tf; cp removed-keep.tf "$M"/removed-keep.tf.txt
spec() { # spec <name> <rows> <cmd>...
  local name="$1" rows="$2"; shift 2
  python3 - "$name" "$rows" "$@" > "$HERE/work/spec-$name.json" <<PYEOF
import json,sys
name, rows, *cmds = sys.argv[1:]
print(json.dumps({"out": "$OUT/"+name, "title": "Terraform v1.17.2", "cwd": "$M", "path_prepend": ["$HERE/../bin"], "cols": 100, "rows": int(rows), "env": {"TF_IN_AUTOMATION": "1"}, "commands": cmds, "hold": 4.0}))
PYEOF
  "$PY" "$REPO/site/scripts/media/termdemo.py" "$HERE/work/spec-$name.json"
}
spec demo 22 "cat removed.tf" \
  "terraform plan -no-color | grep -E '^ +# |^Plan:'" \
  "cp removed-keep.tf.txt removed.tf && grep -A2 lifecycle removed.tf" \
  "terraform plan -no-color | grep -E '^ +# |^Plan:'"
"$PY" "$REPO/site/scripts/media/cover.py" "$OUT/cover.png" "Terraform removed, import and state mv" 'Terraform state without a destroy' \
  '$ terraform plan   (removed block, no lifecycle)' '!Plan: 0 to add, 0 to change, 1 to destroy.' \
  '$ terraform plan   (lifecycle { destroy = false })' '+Plan: 0 to add, 0 to change, 0 to destroy.'
# state-moves.svg is hand-written; edit it directly.
