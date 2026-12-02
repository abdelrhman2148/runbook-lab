---
title: "Terraform removed, import and state mv without a destroy"
description: "Stop managing a Terraform resource, adopt one, or rename one without a destroy in the plan. removed, import and state mv, run side by side with the plans."
pubDate: 2026-12-09
tags: [terraform, state, refactoring]
draft: true
products: [terraform-baseline-pack, secure-defaults-free, devops-template-kits-bundle]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox, local filesystem backend, no cloud account"
  versions: ["Terraform 1.17.2", "hashicorp/local provider 2.9.1", "hashicorp/random provider 3.9.1"]
  evidence: terraform-state-moves
  notTested: "Importing a real cloud object (azurerm, aws), remote backends and state locking, removed blocks for a whole module, import with for_each, and bulk import. random_id stands in for the import examples, because local_file can't be imported. That proves the mechanics, not that a real provider's import ID format or generated config is right."
---

Three things get people nervous about a Terraform plan. A resource has to stop being managed but must survive. A resource already exists and Terraform should adopt it. Or something got a new name and the plan wants to destroy the old one.

Terraform has a tool for each: a `removed` block, an `import` block, and `terraform state mv`. I ran all three against a throwaway config and kept the plans, so you can compare what each one says before you touch real state.

## The setup

Four resources: three files made with the `local` provider and one `random_id`.

```hcl
resource "local_file" "keep" {
  filename = "${path.module}/out/keep.txt"
  content  = "keep\n"
}

resource "local_file" "legacy" {
  filename = "${path.module}/out/legacy.txt"
  content  = "legacy\n"
}

resource "local_file" "old_name" {
  filename = "${path.module}/out/renamed.txt"
  content  = "renamed\n"
}

resource "random_id" "r" { byte_length = 4 }
```

`terraform apply` ended with `Apply complete! Resources: 4 added, 0 changed, 0 destroyed.` The `removed`, `state mv` and `state rm` experiments below each start from their own copy of that applied directory, so they can't affect each other.

## Forget a resource: the removed block

Say `legacy` should stop being Terraform's problem. The file has to stay on disk.

The obvious move is to delete the resource block. Here's the plan for that:

```text
  # local_file.legacy will be destroyed
  # (because local_file.legacy is not in configuration)

Plan: 0 to add, 0 to change, 1 to destroy.
```

A `removed` block says "I took this out on purpose", but it isn't a safety switch by itself. With no `lifecycle` block inside it, the plan was the same:

```hcl
removed {
  from = local_file.legacy
}
```

```text
Plan: 0 to add, 0 to change, 1 to destroy.
```

The part that matters is `destroy = false`:

```hcl
removed {
  from = local_file.legacy

  lifecycle {
    destroy = false
  }
}
```

```text
  # local_file.legacy will no longer be managed by Terraform, but will not be destroyed
  # (destroy = false is set in the configuration)

Plan: 0 to add, 0 to change, 0 to destroy.

Warning: Some objects will no longer be managed by Terraform
```

I applied it. The result was `Apply complete! Resources: 0 added, 0 changed, 0 destroyed.`, `terraform state list` showed three resources (`keep`, `old_name`, `r`) and `ls out` still listed `keep.txt`, `legacy.txt` and `renamed.txt`.

The next plan said `No changes.` and exited 0 with `-detailed-exitcode`, with the `removed` block still in the file. I deleted the block and planned again: same result, exit 0. So in this test the block wasn't needed after the apply. It does no harm to leave it for a while, though, and the plan shows reviewers why the resource block disappeared.

Two mistakes the compiler catches:

- Leave the `resource "local_file" "legacy"` block in place next to its `removed` block and the plan fails with `Error: Removed resource still exists`.
- Point `from` at one instance, such as `local_file.worker[1]`, and you get `Error: Resource instance keys not allowed`. The address has to be the whole resource.

## Rename: state mv

I renamed `old_name` to `new_name` in the config and changed nothing else. The file name and content are identical. Without any move, the plan was:

```text
  # local_file.new_name will be created
  # local_file.old_name will be destroyed
  # (because local_file.old_name is not in configuration)

Plan: 1 to add, 0 to change, 1 to destroy.
```

Then the command:

```bash
terraform state mv local_file.old_name local_file.new_name
```

```text
Move "local_file.old_name" to "local_file.new_name"
Successfully moved 1 object(s).
```

The directory afterwards held a `terraform.tfstate.<number>.backup` file next to the state, and the next plan said `No changes.` with exit code 0.

`terraform state mv -dry-run` prints `Would move "local_file.old_name" to "local_file.new_name"` and writes nothing. I checked: `terraform state list` still showed `old_name` afterwards.

One thing to be straight about: `state mv` changes state right now, before any review. That's the same trade-off as in the [moved blocks post](/posts/terraform-moved-block-module-count-to-for-each/), where a `moved` block did the same job as a plannable, reviewable change. For a plain rename in shared code I'd still reach for `moved`, and keep `state mv` for one-off repairs.

## Why state rm is not the same as removed

I also tried the older command, with the config untouched:

```bash
terraform state rm local_file.keep
```

```text
Removed local_file.keep
Successfully removed 1 resource instance(s).
```

Because the resource block was still there, the next plan was `Plan: 1 to add, 0 to change, 0 to destroy.` and wanted to create `keep` again. I didn't apply it. The point is that `state rm` only edits state, so you also have to delete the block yourself or Terraform will try to bring the resource back. `removed` puts both halves in one reviewable change.

## Adopt a resource: the import block

`local_file` can't be imported at all. Planning an `import` block for it failed:

```text
Error: Resource Import Not Implemented

This resource does not support import. Please contact the provider developer
for additional information.
```

So for the import tests I used `random_id`, which does support it. Treat it as a stand-in. A random ID isn't a remote object, so there's nothing that can be missing or different; real resources have more ways to fail.

First I made Terraform lose track of it with `terraform state rm random_id.r`. The resource block was still in the config, so the plan wanted to make a brand-new one, with the ID as `(known after apply)`:

```text
Plan: 1 to add, 0 to change, 0 to destroy.
```

That's what an unplanned state loss looks like: Terraform doesn't know the object exists. The state before I removed it held the ID `vSB8pw`, which is the provider's import ID for this resource, so I added:

```hcl
import {
  to = random_id.r
  id = "vSB8pw"
}
```

```text
  # random_id.r will be imported

Plan: 1 to import, 0 to add, 0 to change, 0 to destroy.
```

```text
Apply complete! Resources: 1 imported, 0 added, 0 changed, 0 destroyed.
```

The next plan was `No changes.` and exited 0.

## Let Terraform write the resource block

If you don't have the block yet, give Terraform an empty config with only the provider requirement and the `import` block, then plan with `-generate-config-out`:

```bash
terraform plan -generate-config-out=generated.tf
```

It printed `Plan: 1 to import, 0 to add, 0 to change, 0 to destroy.` and a warning that config generation is experimental. The file it wrote:

```hcl
# __generated__ by Terraform from "vSB8pw"
resource "random_id" "r" {
  byte_length = 4
  keepers     = null
  prefix      = null
}
```

For a four-line resource that's fine. For anything bigger the generated block is a first draft, and Terraform's docs recommend reviewing it and trimming attributes. I only checked the output for this one resource type.

## What I'd use when

- Stop managing, keep the thing: `removed` with `destroy = false`. Always write the `lifecycle` block, because leaving it out destroys the resource.
- Adopt something that exists: an `import` block, and `-generate-config-out` as a starting point if you have no code yet.
- Rename or move inside your own code: a `moved` block.
- A one-off fix to state where you can't change the config: `state mv` or `state rm`, with `-dry-run` first and a backup you've checked.

Version note, from HashiCorp's release notes and not from my run: `import` blocks arrived in 1.5 and `removed` blocks in 1.7. I only ran 1.17.2.

## Reproduce it

Everything above came from one script in the evidence folder. It needs the Terraform binary and downloads the two providers on `init`. Each run creates new random IDs, so your `vSB8pw` will differ.

```bash
./run.sh
cat recorded/12-plan-removed-keep.txt
```
