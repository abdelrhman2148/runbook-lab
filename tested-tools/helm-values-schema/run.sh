#!/usr/bin/env bash
# Reproduces every command and output quoted in the helm values.schema.json post. Output goes to ./recorded/
# Needs: ../bin/helm (v4.3.3, see ../setup.sh) and ../bin/kubeconform (v0.8.0). kubeconform fetches schemas over HTTPS.
# No cluster is used. KUBECONFIG points at a file that does not exist so the plain `helm install` case fails the same way everywhere.
set -uo pipefail
cd "$(dirname "$0")"
export PATH="$PWD/../bin:$PATH"
rm -rf recorded work; mkdir -p recorded work
export HELM_CACHE_HOME="$PWD/work/helm-cache" HELM_CONFIG_HOME="$PWD/work/helm-config" HELM_DATA_HOME="$PWD/work/helm-data"
export KUBECONFIG="$PWD/work/no-such-kubeconfig"
R="$PWD/recorded"

run() { # run <outfile> <command...>: record the command line, the output and the exit code
  local out="$R/$1"; shift
  { echo "\$ $*"; "$@"; echo "[exit $?]"; } > "$out" 2>&1
}
runsh() { # runsh <outfile> <shell pipeline>: same, for a pipeline (pipefail on, so a failing first stage shows up)
  local out="$R/$1"; shift
  { echo "\$ $*"; bash -o pipefail -c "$*"; echo "[exit $?]"; } > "$out" 2>&1
}

{ helm version --short; kubeconform -v; uname -sm; } > "$R/00-versions.txt" 2>&1
cd charts

# 1. passing case, then the three commands that validate values: lint, template, install
run 01-lint-pass.txt helm lint webapp
runsh 02-template-pass.txt "helm template r webapp --show-only templates/deployment.yaml"
run 03-lint-wrong-type.txt helm lint webapp --set replicaCount=zero
run 04-template-below-minimum.txt helm template r webapp --set replicaCount=0
run 05-template-three-errors.txt helm template r webapp --set service.port=99999 --set replicaCount=0 --set image.tag=1234
# Helm lists the violations in a different order from run to run; sort those lines by path in the record so reruns diff cleanly
python3 - "$R/05-template-three-errors.txt" <<'PYEOF'
import sys
p = sys.argv[1]; lines = open(p).read().split("\n")
idx = [i for i, l in enumerate(lines) if l.startswith("- at ")]
for i, l in zip(idx, sorted(lines[j] for j in idx)): lines[i] = l
open(p, "w").write("\n".join(lines))
PYEOF
run 06-install-no-cluster.txt helm install r webapp
run 06b-install-no-cluster-bad-value.txt helm install r webapp --set replicaCount=0
run 07-install-dry-run-client-pass.txt helm install r webapp --dry-run=client --hide-secret
sed -i '/^LAST DEPLOYED:/d' "$R/07-install-dry-run-client-pass.txt"   # drop the timestamp line so reruns diff cleanly
run 08-install-dry-run-client-bad.txt helm install r webapp --dry-run=client --set replicaCount=0
run 09-template-skip-schema-validation.txt helm template r webapp --set replicaCount=0 --show-only templates/deployment.yaml --skip-schema-validation

# 2. --set type guessing vs a string schema
runsh 10-set-tag-1.30.txt "helm template r webapp --set image.tag=1.30 | grep image:"
run 11-set-tag-1234.txt helm template r webapp --set image.tag=1234
runsh 12-set-string-tag-1234.txt "helm template r webapp --set-string image.tag=1234 | grep image:"
run 13-values-file-tag-float.txt helm template r webapp -f ../tag-float.yaml
runsh 13b-values-file-tag-float-skip-schema.txt "helm template r webapp -f ../tag-float.yaml --skip-schema-validation --show-only templates/deployment.yaml | grep image:"

# 3. subcharts
run 14-subchart-bad-value-template.txt helm template r webapp --set cache.maxMemoryMb=8
run 15-subchart-bad-value-lint.txt helm lint webapp --set cache.maxMemoryMb=8
run 16-subchart-disabled-bad-value-template.txt helm template r webapp --set cache.enabled=false --set cache.maxMemoryMb=8
run 17-subchart-disabled-bad-value-lint.txt helm lint webapp --set cache.enabled=false --set cache.maxMemoryMb=8

# 4. what a schema without additionalProperties: false lets through
runsh 18-typo-loose-schema.txt "helm template r webapp --set replicaCout=5 --show-only templates/deployment.yaml"
run 19-typo-strict-schema.txt helm template r webapp-strict --set replicaCout=5
run 20-strict-ok.txt helm lint webapp-strict
# subchart schema with additionalProperties: false but without the keys Helm adds (global, and the parent's enabled flag)
cp -r webapp-strict ../work/strict-nosub
jq 'del(.properties.enabled, .properties.global)' webapp-strict/charts/cache/values.schema.json > ../work/strict-nosub/charts/cache/values.schema.json
run 21-strict-subchart-missing-global.txt helm template r ../work/strict-nosub
# Helm prints these two names in a different order from run to run; sort them in the record so reruns diff cleanly
sed -i "s/'global', 'enabled' not allowed/'enabled', 'global' not allowed/" "$R/21-strict-subchart-missing-global.txt"

# 5. kubeconform on the rendered output
runsh 22-kubeconform-rendered-pass.txt "helm template r webapp | kubeconform -strict -summary -"
runsh 23-kubeconform-typo-value-passes.txt "helm template r webapp --set replicaCout=5 | kubeconform -strict -summary -"
# same chart, but the template quotes replicas: the schema only looks at values, so lint and the schema still pass
cp -r webapp ../work/quoted
sed -i 's/replicas: {{ .Values.replicaCount }}/replicas: {{ .Values.replicaCount | quote }}/' ../work/quoted/templates/deployment.yaml
run 24-quoted-lint.txt helm lint ../work/quoted
runsh 25-kubeconform-quoted-fails.txt "helm template r ../work/quoted | kubeconform -strict -summary -"
