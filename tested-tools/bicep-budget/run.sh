#!/usr/bin/env bash
# Reproduces every command shown in the post. Output is saved in ./recorded/
# Needs only the bicep binary and python3. No Azure login, no network calls to Azure.
set -uo pipefail
cd "$(dirname "$0")"
export PATH="$PWD/../bin:$PATH"
rm -rf recorded work; mkdir recorded work
R=recorded
SUB=00000000-0000-0000-0000-000000000000
bicep --version > $R/00-version.txt

# 1. the good template: build, lint, params, and the final notifications
bicep build ok/main.bicep --stdout > $R/01-compiled.json 2> $R/01-build-messages.txt; echo "exit code: $?" >> $R/01-build-messages.txt
bicep lint ok/main.bicep > $R/02-lint.txt 2>&1; echo "exit code: $?" >> $R/02-lint.txt
bicep build-params ok/main.bicepparam --stdout > /dev/null 2> $R/03-build-params.txt; echo "exit code: $?" >> $R/03-build-params.txt
cp ok/main.bicep ok/main.bicepparam work/
(cd work && bicep snapshot main.bicepparam --subscription-id $SUB --location westeurope > ../$R/04-snapshot-messages.txt 2>&1; echo "exit code: $?" >> ../$R/04-snapshot-messages.txt)
cp work/main.snapshot.json $R/04-snapshot.json
python3 - <<'PY' > $R/05-snapshot-summary.txt
import json
d = json.load(open("recorded/04-snapshot.json"))
r = d["predictedResources"][0]
n = r["properties"]["notifications"]
print("resource:", r["type"], r["apiVersion"])
print("startDate:", r["properties"]["timePeriod"]["startDate"], " amount:", r["properties"]["amount"], " timeGrain:", r["properties"]["timeGrain"])
print("notifications:", len(n))
for k, v in n.items():
    print(f"  {k}: {v['thresholdType']} {v['operator']} {v['threshold']}%")
print("diagnostics:", len(d["diagnostics"]))
PY

# 2. same file on the newest API version listed in Microsoft Learn, and one that does not exist
sed "s/budgets@2023-11-01/budgets@2026-06-01/" ok/main.bicep > work/newest.bicep
bicep build work/newest.bicep --stdout > /dev/null 2> $R/10-build-2026-06-01.txt; echo "exit code: $?" >> $R/10-build-2026-06-01.txt
sed "s/budgets@2023-11-01/budgets@2030-01-01/" ok/main.bicep > work/future.bicep
bicep build work/future.bicep --stdout > /dev/null 2> $R/11-build-2030-01-01.txt; echo "exit code: $?" >> $R/11-build-2030-01-01.txt; sed -i "s#.*/work/#work/#" $R/11-build-2030-01-01.txt

# 3. resource group scope (targetScope line removed)
bicep build rg/main.bicep --stdout > $R/12-rg-scope-compiled.json 2> $R/12-rg-scope-messages.txt; echo "exit code: $?" >> $R/12-rg-scope-messages.txt
grep -m1 '"\$schema"' $R/12-rg-scope-compiled.json > $R/12-rg-scope-schema.txt
grep -m1 '"\$schema"' $R/01-compiled.json > $R/01-schema.txt

# 4. mistakes the compiler catches
for f in literal-typos bad-enums; do
  bicep build broken/$f.bicep --stdout > /dev/null 2> $R/20-build-$f.txt; echo "exit code: $?" >> $R/20-build-$f.txt
  bicep lint broken/$f.bicep > $R/21-lint-$f.txt 2>&1; echo "exit code: $?" >> $R/21-lint-$f.txt
  sed -i "s#.*/broken/#broken/#" $R/20-build-$f.txt $R/21-lint-$f.txt
done
{ bicep build broken/literal-typos.bicep --stdout 2>&1 >/dev/null | grep -q -E "BCP(035|089)" && echo "gate: BCP035/BCP089 found, CI would exit 1" || echo "gate: not found"; } > $R/22-grep-gate.txt

sed "s/budgets@2023-11-01/budgets@2026-06-01/" broken/bad-enums.bicep > work/bad-enums-newest.bicep
bicep build work/bad-enums-newest.bicep --stdout > /dev/null 2> $R/23-build-bad-enums-2026-06-01.txt; echo "exit code: $?" >> $R/23-build-bad-enums-2026-06-01.txt

# 5. mistakes the compiler does not catch
bicep build broken/rules-not-checked.bicep --stdout > /dev/null 2> $R/30-build-rules-not-checked.txt; echo "exit code: $?" >> $R/30-build-rules-not-checked.txt
bicep lint broken/rules-not-checked.bicep > $R/31-lint-rules-not-checked.txt 2>&1; echo "exit code: $?" >> $R/31-lint-rules-not-checked.txt
bicep build broken/typo-in-variable.bicep --stdout > /dev/null 2> $R/32-build-typo-in-variable.txt; echo "exit code: $?" >> $R/32-build-typo-in-variable.txt

# 6. six actual thresholds plus the forecast = seven notifications; snapshot counts them
cat > work/seven.bicepparam <<'PARAM'
using './seven.bicep'

param amount = 200
param startDate = '2027-01-01'
param contactEmails = ['ops@example.com']
param actualThresholds = [10, 25, 50, 75, 90, 100]
PARAM
cp ok/main.bicep work/seven.bicep
(cd work && bicep snapshot seven.bicepparam --subscription-id $SUB --location westeurope > ../$R/40-snapshot-seven-messages.txt 2>&1; echo "exit code: $?" >> ../$R/40-snapshot-seven-messages.txt)
python3 - <<'PY' > $R/41-seven-count.txt
import json
d = json.load(open("work/seven.snapshot.json"))
n = d["predictedResources"][0]["properties"]["notifications"]
print("notifications:", len(n), "(Microsoft Learn: up to five)")
print("diagnostics:", len(d["diagnostics"]))
PY

# 7. the notification-count check from the post, run on both snapshots
cat > work/check_count.py <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
n = d["predictedResources"][0]["properties"]["notifications"]
try:
    assert len(n) <= 5, f"{len(n)} notifications, limit is 5"
    print(sys.argv[1], "OK,", len(n), "notifications")
except AssertionError as e:
    print(sys.argv[1], "FAIL:", e); sys.exit(1)
PY
{ python3 work/check_count.py work/main.snapshot.json; echo "exit code: $?"; python3 work/check_count.py work/seven.snapshot.json; echo "exit code: $?"; } > $R/42-count-check.txt 2>&1
sed -i "s#work/#snapshot-#" $R/42-count-check.txt
