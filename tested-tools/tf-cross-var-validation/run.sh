#!/usr/bin/env bash
# Reproduces every command shown in the post. Output is saved in ./recorded/
# Needs terraform 1.17.2 (../bin) and terraform 1.8.5 (../bin185, from setup.sh). No providers beyond the built-in terraform_data.
set -uo pipefail
cd "$(dirname "$0")"
export TF_IN_AUTOMATION=1
NEW="$PWD/../bin/terraform"
OLD="$PWD/../bin185/terraform"
rm -rf work recorded; mkdir -p work recorded
R="$PWD/recorded"
$NEW version | head -1 > $R/00-version.txt
$OLD version | head -1 >> $R/00-version.txt

# usage: t <label> <dir> <terraform binary> <command and args...>
t() {
  local label=$1 dir=$2 tf=$3; shift 3
  rm -rf work/$label; cp -r $dir work/$label
  ( cd work/$label && $tf init -no-color > /dev/null 2>&1; $tf "$@" -no-color > $R/$label.txt 2>&1; echo "exit code: $?" >> $R/$label.txt )
}

# 1. basic cross-variable rule
t 10-plan-ok               a-basic $NEW plan
t 11-plan-max-below-min    a-basic $NEW plan -var max_size=1
t 12-plan-min-raised       a-basic $NEW plan -var min_size=9
t 13-old-terraform-1.8.5   a-basic $OLD validate

# 2. null in an optional variable
t 20-null-unguarded-plan   b-null         $NEW plan
t 21-null-unguarded-validate b-null       $NEW validate
t 22-null-guarded-plan     b-null-guarded $NEW plan
t 23-null-guarded-fails    b-null-guarded $NEW plan -var burst_max=3

# 3. what else a validation can reference
t 30-mutual-references     c-cycle $NEW plan
t 31-local-passes          d-local $NEW plan -var n=1
t 32-local-fails           d-local $NEW plan
t 33-sensitive             e-sensitive $NEW plan -var user=averyverylongname -var short=SECRETVAL
t 34-two-failing           f-two-failing $NEW plan

# 4. a resource attribute that is unknown at plan time
t 40-resource-ref-plan     g-resource-ref $NEW plan
rm -rf work/41; cp -r g-resource-ref work/41
( cd work/41 && $NEW init -no-color > /dev/null 2>&1
  $NEW apply -auto-approve -no-color > $R/41-resource-ref-apply.txt 2>&1; echo "exit code: $?" >> $R/41-resource-ref-apply.txt
  $NEW state list > $R/42-resource-ref-state-after-failed-apply.txt 2>&1
  $NEW plan -no-color > $R/43-resource-ref-plan-afterwards.txt 2>&1; echo "exit code: $?" >> $R/43-resource-ref-plan-afterwards.txt )

# 5. the same rule as a precondition and as a check block
rm -rf work/50; cp -r h-precondition work/50
( cd work/50 && $NEW init -no-color > /dev/null 2>&1
  $NEW plan -no-color > $R/50-precondition-plan.txt 2>&1; echo "exit code: $?" >> $R/50-precondition-plan.txt
  $NEW apply -auto-approve -no-color > $R/51-precondition-apply.txt 2>&1; echo "exit code: $?" >> $R/51-precondition-apply.txt
  $NEW state list > $R/52-precondition-state-after-failed-apply.txt 2>&1 )
t 53-check-block-plan i-check $NEW plan

# 6. terraform test with expect_failures
rm -rf work/60; cp -r k-test work/60
( cd work/60 && $NEW init -no-color > /dev/null 2>&1; $NEW test -no-color > $R/60-test.txt 2>&1; echo "exit code: $?" >> $R/60-test.txt )
