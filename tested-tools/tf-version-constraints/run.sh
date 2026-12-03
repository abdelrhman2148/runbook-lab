#!/usr/bin/env bash
# Evidence for the Terraform version constraint checker (site/src/lib/tfconstraints.ts).
# 1. builds a Go "oracle" with the two libraries Terraform uses (hashicorp/go-version for required_version,
#    apparentlymart/go-versions for provider versions) and cross-checks the tool on a generated matrix;
# 2. runs real Terraform 1.17.2 and 1.8.5 against required_version constraints;
# 3. runs real `terraform init` against a local filesystem mirror of a fake provider with several versions,
#    and records which version Terraform picks for each constraint.
# Needs: go, node >= 22, ../bin/terraform (1.17.2) and ../bin185/terraform (1.8.5) from ../setup.sh. No cloud, no registry.
set -uo pipefail
cd "$(dirname "$0")"
export TF_IN_AUTOMATION=1 CHECKPOINT_DISABLE=1
NEW="$PWD/../bin/terraform"; OLD="$PWD/../bin185/terraform"
rm -rf work recorded; mkdir -p work recorded; R="$PWD/recorded"

{ echo "date: $(date -u +%Y-%m-%dT%H:%MZ)"; $NEW version | head -1; $OLD version | head -1; go version; echo "node $(node --version)";
  grep -E 'go-version|go-versions' oracle/go.mod | sed 's/^\s*/go module: /'; } > $R/00-versions.txt

# 1. oracle + matrix
( cd oracle && go build -o oracle . ) || { echo "oracle build failed"; exit 1; }
node compare.mjs > $R/10-matrix-summary.txt 2>&1; echo "exit code: $?" >> $R/10-matrix-summary.txt

# 2. required_version with real Terraform
core() {  # usage: core <label> <constraint>
  local label=$1 c=$2
  for tf in NEW OLD; do
    local bin=${!tf} d=work/$label-$tf; mkdir -p $d
    printf 'terraform {\n  required_version = "%s"\n}\n' "$c" > $d/main.tf
    { echo "constraint: \"$c\""; echo "terraform: $($bin version | head -1)"; echo "--- terraform init -backend=false"
      ( cd $d && $bin init -backend=false -no-color 2>&1 ); echo "exit code: $?"; } > $R/$label-$tf.txt
  done
  echo "tool says: $(node tool-say.mjs core "$c" 1.17.2,1.8.5)" >> $R/$label-NEW.txt
}
core 20-core-tilde-one        "~> 1"
core 21-core-tilde-zero       "~> 0"
core 22-core-tilde-0.15       "~> 0.15"
core 23-core-tilde-1.8.0      "~> 1.8.0"
core 24-core-tilde-1.8        "~> 1.8"
core 25-core-v-prefix         ">= v1.8"
core 26-core-prerelease       ">= 1.9.0-beta1"
core 27-core-trailing-comma   ">= 1.0,"
core 28-core-range            ">= 1.8, < 1.9"

# 3. provider versions with real terraform init and a local mirror of a fake provider
M=$PWD/work/mirror
for v in 1.9.0 2.0.0-beta1 2.0.0 2.0.5 2.1.0 3.0.0; do
  mkdir -p $M/example.com/lab/dummy/$v/linux_amd64
  printf '#!/bin/sh\necho "fake provider, never executed by init"\nexit 1\n' > $M/example.com/lab/dummy/$v/linux_amd64/terraform-provider-dummy_v$v
  chmod +x $M/example.com/lab/dummy/$v/linux_amd64/terraform-provider-dummy_v$v
done
ls -R $M | grep -E '^[0-9]' | sort -V | uniq > $R/30-mirror-versions.txt
prov() {  # usage: prov <label> <constraint>   (empty constraint = no version argument)
  local label=$1 c=$2; local d=work/$label; mkdir -p $d
  if [ "$c" = "__EMPTY_STRING__" ]; then ver='      version = ""'; c=""; elif [ -n "$c" ]; then ver="      version = \"$c\""; else ver=""; fi
  printf 'terraform {\n  required_providers {\n    dummy = {\n      source  = "example.com/lab/dummy"\n%s\n    }\n  }\n}\n' "$ver" > $d/main.tf
  { echo "constraint: \"$c\"$([ -z "$ver" ] && echo " (no version argument)")"; echo "mirror has: $(paste -sd' ' $R/30-mirror-versions.txt)"; echo "--- terraform init -plugin-dir=<mirror>"
    ( cd $d && $NEW init -backend=false -plugin-dir=$M -no-color 2>&1 ); echo "exit code: $?"
    echo "--- .terraform.lock.hcl version line"; grep -E '^\s*version' $d/.terraform.lock.hcl 2>/dev/null || echo "(no lock file)"
    echo "tool says: $(node tool-say.mjs provider "$c" "$(paste -sd, $R/30-mirror-versions.txt)")"; } > $R/$label.txt
}
prov 31-prov-tilde-2.0        "~> 2.0"
prov 32-prov-tilde-2.0.0      "~> 2.0.0"
prov 33-prov-tilde-one        "~> 1"
prov 34-prov-gte-beta         ">= 2.0.0-beta1, < 2.0.0"
prov 35-prov-exact-beta       "2.0.0-beta1"
prov 36-prov-eq-2.0           "= 2.0"
prov 37-prov-no-upper         ">= 1.0"
prov 38-prov-v-prefix         ">= v2.0"
prov 39-prov-no-constraint    ""
prov 40-prov-trailing-comma   ">= 2.0,"
prov 41-prov-empty-string     "__EMPTY_STRING__"
echo "done; outputs in $R"  # (50-browser-chromium.txt is written by the optional step below)
# Optional browser smoke test of the built page (needs Playwright + Chromium; run from repo root after `npm run build`):
#   python3 -m http.server 4399 -d site/dist &
#   BASE=http://127.0.0.1:4399 PW_DIR=/path/to/node_modules node tested-tools/tf-version-constraints/browser_check.mjs > tested-tools/tf-version-constraints/recorded/50-browser-chromium.txt
