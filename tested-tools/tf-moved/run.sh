#!/usr/bin/env bash
# Reproduces every command shown in the post. Output is saved in ./recorded/
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$PWD/../bin:$PATH"
rm -rf work recorded; mkdir -p recorded
cp -r step1 work1 2>/dev/null || true; rm -rf work; mv work1 work
cd work
terraform version | head -1 > ../recorded/00-version.txt
terraform init -no-color > ../recorded/01-init.txt
terraform apply -auto-approve -no-color > ../recorded/02-apply-original.txt
cd ..
# Branch A: refactor WITHOUT moved blocks
rm -rf work-nomoved; cp -r work work-nomoved
cp refactor/main.tf work-nomoved/main.tf; mkdir -p work-nomoved/modules; cp -r refactor/modules/* work-nomoved/modules/
(cd work-nomoved && terraform init -no-color > ../recorded/03-init-nomoved.txt && terraform plan -no-color > ../recorded/04-plan-without-moved.txt || true)
# Branch B: refactor WITH moved blocks
rm -rf work-moved; cp -r work work-moved
cp refactor/main.tf work-moved/main.tf; cp refactor/moved.tf work-moved/moved.tf; mkdir -p work-moved/modules; cp -r refactor/modules/* work-moved/modules/
cd work-moved
terraform init -no-color > ../recorded/05-init-moved.txt
terraform plan -no-color > ../recorded/06-plan-with-moved.txt
terraform apply -auto-approve -no-color > ../recorded/07-apply-with-moved.txt
terraform plan -no-color -detailed-exitcode > ../recorded/08-plan-after.txt && echo "exit code: 0" >> ../recorded/08-plan-after.txt
terraform state list > ../recorded/09-state-list.txt
ls out > ../recorded/10-files-still-there.txt
