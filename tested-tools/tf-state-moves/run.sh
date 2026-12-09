#!/usr/bin/env bash
# Reproduces every command shown in the post. Output is saved in ./recorded/
# Needs only the terraform binary (hashicorp/local and hashicorp/random are downloaded on init).
# Then read any output, for example: cat recorded/12-plan-removed-keep.txt
set -uo pipefail
cd "$(dirname "$0")"
export PATH="$PWD/../bin:$PATH"
export TF_IN_AUTOMATION=1
rm -rf work-* recorded; mkdir -p recorded
R="$PWD/recorded"

terraform version | head -1 > $R/00-version.txt

# --- baseline: four resources, applied once ---------------------------------
mkdir work-base && cp step1/main.tf work-base/ && cd work-base
terraform init -no-color > $R/01-init.txt
terraform apply -auto-approve -no-color > $R/02-apply-baseline.txt
terraform state list > $R/03-state-baseline.txt
RID=$(terraform show -json | python3 -c 'import json,sys;d=json.load(sys.stdin);print([r["values"]["b64_url"] for r in d["values"]["root_module"]["resources"] if r["type"]=="random_id"][0])')
echo "$RID" > $R/04-random-id.txt
cd ..
fork() { rm -rf "$1"; cp -r work-base "$1"; }

# --- 1. just delete the resource block --------------------------------------
fork work-delete; cp delete/main.tf work-delete/main.tf
(cd work-delete && terraform plan -no-color > $R/10-plan-block-deleted.txt)

# --- 2. removed block, default behaviour (no lifecycle block) ---------------
fork work-removed-default; cp delete/main.tf work-removed-default/main.tf; cp removed-default.tf work-removed-default/removed.tf
(cd work-removed-default && terraform plan -no-color > $R/11-plan-removed-default.txt)

# --- 3. removed block with destroy = false ----------------------------------
fork work-removed-keep; cp delete/main.tf work-removed-keep/main.tf; cp removed-keep.tf work-removed-keep/removed.tf
cd work-removed-keep
terraform plan -no-color > $R/12-plan-removed-keep.txt
terraform apply -auto-approve -no-color > $R/13-apply-removed-keep.txt
terraform state list > $R/14-state-after-removed.txt
ls out > $R/15-files-after-removed.txt
terraform plan -no-color -detailed-exitcode > $R/16-plan-with-removed-block-still-there.txt; echo "exit code: $?" >> $R/16-plan-with-removed-block-still-there.txt
rm removed.tf
terraform plan -no-color -detailed-exitcode > $R/17-plan-after-removing-block.txt; echo "exit code: $?" >> $R/17-plan-after-removing-block.txt
cd ..

# --- 4. rename with terraform state mv --------------------------------------
fork work-mv; cp rename/main.tf work-mv/main.tf
cd work-mv
terraform plan -no-color > $R/20-plan-renamed-no-move.txt
terraform state mv local_file.old_name local_file.new_name > $R/21-state-mv.txt 2>&1
ls > $R/22-dir-after-state-mv.txt
terraform plan -no-color -detailed-exitcode > $R/23-plan-after-state-mv.txt; echo "exit code: $?" >> $R/23-plan-after-state-mv.txt
cd ..

# --- 5. terraform state rm, config left alone -------------------------------
fork work-rm
cd work-rm
terraform state rm local_file.keep > $R/30-state-rm.txt 2>&1
terraform plan -no-color > $R/31-plan-after-state-rm.txt
cd ..

# --- 6. import block for something that is in the config but not in state ---
fork work-import
cd work-import
terraform state rm random_id.r > $R/40-state-rm-random-id.txt 2>&1
terraform plan -no-color > $R/41-plan-before-import.txt
cat > import.tf <<IMP
import {
  to = random_id.r
  id = "$RID"
}
IMP
cp import.tf $R/42-import.tf.txt
terraform plan -no-color > $R/43-plan-with-import.txt
terraform apply -auto-approve -no-color > $R/44-apply-import.txt
terraform plan -no-color -detailed-exitcode > $R/45-plan-after-import.txt; echo "exit code: $?" >> $R/45-plan-after-import.txt
terraform state list > $R/46-state-after-import.txt
cd ..

# --- 7. generate the config for a resource that is not in the config --------
mkdir work-generate && cd work-generate
cat > main.tf <<'TF'
terraform {
  required_providers {
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}
TF
cat > import.tf <<IMP
import {
  to = random_id.r
  id = "$RID"
}
IMP
terraform init -no-color > /dev/null
terraform plan -no-color -generate-config-out=generated.tf > $R/50-plan-generate-config.txt 2>&1; echo "exit code: $?" >> $R/50-plan-generate-config.txt
cp generated.tf $R/51-generated.tf.txt
cd ..

# --- 8. does local_file support import? -------------------------------------
mkdir work-localimport && cd work-localimport
cat > main.tf <<'TF'
terraform {
  required_providers {
    local = { source = "hashicorp/local", version = "~> 2.5" }
  }
}
resource "local_file" "keep" {
  filename = "${path.module}/out/keep.txt"
  content  = "keep\n"
}
import {
  to = local_file.keep
  id = "./out/keep.txt"
}
TF
mkdir out; printf 'keep\n' > out/keep.txt
terraform init -no-color > /dev/null
terraform plan -no-color > $R/60-plan-import-local-file.txt 2>&1; echo "exit code: $?" >> $R/60-plan-import-local-file.txt

cd ..

# --- 9. removed block while the resource block still exists -----------------
fork work-removed-conflict; cp step1/main.tf work-removed-conflict/main.tf; cp removed-keep.tf work-removed-conflict/removed.tf
(cd work-removed-conflict && terraform plan -no-color > $R/70-plan-removed-and-resource-both.txt 2>&1; echo "exit code: $?" >> $R/70-plan-removed-and-resource-both.txt)

# --- 10. state mv -dry-run ---------------------------------------------------
fork work-dryrun; cp rename/main.tf work-dryrun/main.tf
(cd work-dryrun && terraform state mv -dry-run local_file.old_name local_file.new_name > $R/71-state-mv-dry-run.txt 2>&1; terraform state list > $R/72-state-after-dry-run.txt; ls > $R/73-dir-after-dry-run.txt)

# --- 11. removed block with an instance key ----------------------------------
mkdir work-instancekey && cd work-instancekey
cat > main.tf <<'TF'
terraform {
  required_providers {
    local = { source = "hashicorp/local", version = "~> 2.5" }
  }
}
resource "local_file" "worker" {
  count    = 2
  filename = "${path.module}/out/worker-${count.index}.txt"
  content  = "worker ${count.index}\n"
}
TF
terraform init -no-color > /dev/null && terraform apply -auto-approve -no-color > /dev/null
cat > main.tf <<'TF'
terraform {
  required_providers {
    local = { source = "hashicorp/local", version = "~> 2.5" }
  }
}
resource "local_file" "worker" {
  count    = 1
  filename = "${path.module}/out/worker-${count.index}.txt"
  content  = "worker ${count.index}\n"
}
removed {
  from = local_file.worker[1]
  lifecycle {
    destroy = false
  }
}
TF
terraform plan -no-color > $R/74-plan-removed-instance-key.txt 2>&1; echo "exit code: $?" >> $R/74-plan-removed-instance-key.txt
cd ..

# --- 12. removed block while an output still references the resource -------
fork work-removed-ref; cp delete/main.tf work-removed-ref/main.tf; cp removed-keep.tf work-removed-ref/removed.tf
cat > work-removed-ref/outputs.tf <<'TF'
output "legacy_path" {
  value = local_file.legacy.filename
}
TF
cp work-removed-ref/outputs.tf $R/80-outputs.tf.txt
(cd work-removed-ref && terraform validate -no-color > $R/81-validate-dangling-ref.txt 2>&1; echo "exit code: $?" >> $R/81-validate-dangling-ref.txt
 terraform plan -no-color > $R/82-plan-dangling-ref.txt 2>&1; echo "exit code: $?" >> $R/82-plan-dangling-ref.txt)

# --- 13. removed block for a whole module -----------------------------------
mkdir -p work-module/modules/files && cd work-module
cat > modules/files/main.tf <<'TF'
terraform {
  required_providers {
    local = { source = "hashicorp/local" }
  }
}
resource "local_file" "a" {
  filename = "${path.root}/out/module-a.txt"
  content  = "a\n"
}
resource "local_file" "b" {
  filename = "${path.root}/out/module-b.txt"
  content  = "b\n"
}
TF
cat > main.tf <<'TF'
terraform {
  required_providers {
    local = { source = "hashicorp/local", version = "~> 2.5" }
  }
}
module "files" {
  source = "./modules/files"
}
TF
terraform init -no-color > /dev/null && terraform apply -auto-approve -no-color > /dev/null
terraform state list > $R/83-module-state-before.txt
cp main.tf main.tf.with-module
cat > main.tf <<'TF'
terraform {
  required_providers {
    local = { source = "hashicorp/local", version = "~> 2.5" }
  }
}
TF
terraform plan -no-color > $R/84-plan-module-block-deleted.txt 2>&1
cat > removed.tf <<'TF'
removed {
  from = module.files

  lifecycle {
    destroy = false
  }
}
TF
cp removed.tf $R/85-removed-module.tf.txt
terraform plan -no-color > $R/86-plan-removed-module.txt 2>&1
terraform apply -auto-approve -no-color > $R/87-apply-removed-module.txt 2>&1
terraform state list > $R/88-module-state-after.txt; echo "lines in state list: $(terraform state list | wc -l)" >> $R/88-module-state-after.txt
ls out > $R/89-module-files-after.txt
cd ..

# --- 14. import with for_each -------------------------------------------------
mkdir work-import-foreach && cd work-import-foreach
cat > main.tf <<'TF'
terraform {
  required_providers {
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}
resource "random_id" "env" {
  for_each    = toset(["dev", "prod"])
  byte_length = 4
}
TF
terraform init -no-color > /dev/null && terraform apply -auto-approve -no-color > /dev/null
DEV=$(terraform show -json | python3 -c 'import json,sys;d=json.load(sys.stdin);print([r["values"]["b64_url"] for r in d["values"]["root_module"]["resources"] if r["index"]=="dev"][0])')
PROD=$(terraform show -json | python3 -c 'import json,sys;d=json.load(sys.stdin);print([r["values"]["b64_url"] for r in d["values"]["root_module"]["resources"] if r["index"]=="prod"][0])')
terraform state rm 'random_id.env["dev"]' 'random_id.env["prod"]' > $R/90-state-rm-foreach.txt 2>&1
cat > import.tf <<IMP
locals {
  existing_ids = {
    dev  = "$DEV"
    prod = "$PROD"
  }
}

import {
  for_each = local.existing_ids
  to       = random_id.env[each.key]
  id       = each.value
}
IMP
cp import.tf $R/91-import-foreach.tf.txt
terraform plan -no-color > $R/92-plan-import-foreach.txt 2>&1; echo "exit code: $?" >> $R/92-plan-import-foreach.txt
terraform apply -auto-approve -no-color > $R/93-apply-import-foreach.txt 2>&1
terraform plan -no-color -detailed-exitcode > $R/94-plan-after-import-foreach.txt 2>&1; echo "exit code: $?" >> $R/94-plan-after-import-foreach.txt
cd ..

# --- 15. -generate-config-out pointed at a file that already exists ----------
cd work-generate
terraform plan -no-color -generate-config-out=generated.tf > $R/95-generate-config-existing-file.txt 2>&1; echo "exit code: $?" >> $R/95-generate-config-existing-file.txt
cd ..
