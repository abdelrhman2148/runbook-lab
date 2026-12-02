#!/usr/bin/env bash
# Reproduces every command shown in the post. Output is saved in ./recorded/
# Needs only the terraform binary. It downloads the azurerm provider on init (free, no login).
# No Azure credentials are set anywhere, and the tests never create anything in Azure.
set -uo pipefail
cd "$(dirname "$0")"
export PATH="$PWD/../bin:$PATH"
export TF_IN_AUTOMATION=1
unset ARM_SUBSCRIPTION_ID ARM_CLIENT_ID ARM_CLIENT_SECRET ARM_TENANT_ID
rm -rf work recorded; mkdir -p work recorded
R="$PWD/recorded"
terraform version | head -1 > $R/00-version.txt

cp -r module work/module
cd work/module
terraform init -no-color > $R/01-init.txt 2>&1
grep -A1 'provider "registry' .terraform.lock.hcl | grep -E 'provider|version' > $R/02-lock.txt
terraform validate -no-color > $R/03-validate.txt 2>&1

# The passing suite: two test files, seven run blocks.
T0=$(date +%s.%N)
terraform test -no-color > $R/10-test-suite.txt 2>&1; echo "exit code: $?" >> $R/10-test-suite.txt
python3 -c "import sys;print('terraform test wall time: %.1f s' % (float(sys.argv[2])-float(sys.argv[1])))" $T0 $(date +%s.%N) > $R/12-test-time.txt
terraform test -no-color -verbose -filter=tests/defaults.tftest.hcl > $R/11-test-defaults-verbose.txt 2>&1; echo "exit code: $?" >> $R/11-test-defaults-verbose.txt
cd ../..

# Each demo directory holds one test file that is meant to fail. Same module, different tests.
for d in demo/*/; do
  n=$(basename "$d")
  rm -rf work/$n; mkdir -p work/$n/tests
  cp module/main.tf work/$n/
  cp "$d/t.tftest.hcl" work/$n/tests/
  # reuse the already-downloaded provider instead of downloading again
  (cd work/$n && terraform init -no-color > /dev/null 2>&1 && terraform test -no-color > $R/2-$n.txt 2>&1; echo "exit code: $?" >> $R/2-$n.txt)
done

# Negative control: break the module on purpose, the suite should notice.
rm -rf work/mutant; mkdir -p work/mutant/tests
cp module/main.tf work/mutant/; cp module/tests/*.tftest.hcl work/mutant/tests/
sed -i 's/min_tls_version               = "TLS1_2"/min_tls_version               = "TLS1_0"/; s/public_network_access_enabled = false/public_network_access_enabled = true/' work/mutant/main.tf
diff <(cat module/main.tf) work/mutant/main.tf > $R/40-mutation-diff.txt
(cd work/mutant && terraform init -no-color > /dev/null 2>&1 && terraform test -no-color > $R/41-test-suite-mutant.txt 2>&1; echo "exit code: $?" >> $R/41-test-suite-mutant.txt)

# An invalid argument value inside the module, caught by the provider schema under the mock.
rm -rf work/badtls; mkdir -p work/badtls/tests
cp module/main.tf work/badtls/; cp demo/f-provider-validation/t.tftest.hcl work/badtls/tests/
sed -i 's/min_tls_version               = "TLS1_2"/min_tls_version               = "TLS1_5"/' work/badtls/main.tf
sed -i 's/name = "DEMO-Bad_Name"/name = "demo"/; s/bad_account_name/bad_tls_value/' work/badtls/tests/t.tftest.hcl
(cd work/badtls && terraform init -no-color > /dev/null 2>&1 && terraform test -no-color > $R/42-test-bad-tls-value.txt 2>&1; echo "exit code: $?" >> $R/42-test-bad-tls-value.txt)
