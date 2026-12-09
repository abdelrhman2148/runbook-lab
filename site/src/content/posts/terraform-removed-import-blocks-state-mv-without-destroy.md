---
title: "Terraform removed, import and state mv without a destroy"
description: "Stop managing a Terraform resource or a whole module, adopt existing ones, or rename one without a destroy in the plan. removed, import and state mv, with the real plans."
pubDate: 2026-12-09
tags: [terraform, state, refactoring]
draft: false
hero:
  src: /media/terraform-removed-import/cover.png
  alt: "Terminal card: terraform plan with a removed block and no lifecycle block says 1 to destroy; with destroy = false it says 0 to destroy"
  width: 1200
  height: 630
products: [terraform-baseline-pack, secure-defaults-free, devops-template-kits-bundle]
affiliates: []
tested:
  date: 2026-12-08
  environment: "Linux x86_64 sandbox, local filesystem backend, no cloud account"
  versions: ["Terraform 1.17.2", "hashicorp/local provider 2.9.1", "hashicorp/random provider 3.9.1"]
  evidence: terraform-state-moves
  notTested: "Importing a real cloud object (azurerm, aws), remote backends and state locking, nested modules or module instances with count or for_each in a removed block, bulk import with terraform query, and any Terraform version other than 1.17.2. random_id stands in for the import examples, because local_file can't be imported. That proves the mechanics, not that a real provider's import ID format or generated config is right."
---

To stop managing a Terraform resource without deleting it, replace its `resource` block with a `removed` block and put `lifecycle { destroy = false }` inside. Leave the `lifecycle` block out and the plan still says `1 to destroy`, exactly as if you had just deleted the block. I ran both on Terraform 1.17.2 and the plans are below.

The other two jobs have their own tools. An `import` block adopts something that already exists, and shows up in the plan as `1 to import`. A rename is `terraform state mv`, which edits state on the spot, or a `moved` block, which waits for the plan. I ran each one against a throwaway config with the `local` and `random` providers and kept every plan.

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

`terraform apply` ended with `Apply complete! Resources: 4 added, 0 changed, 0 destroyed.` Every experiment below starts from its own copy of that applied directory, so none of them can affect another.

## Forget a resource: the removed block

Say `legacy` should stop being Terraform's problem. The file has to stay on disk.

The obvious move is to delete the resource block. Here's the plan for that:

```text
  # local_file.legacy will be destroyed
  # (because local_file.legacy is not in configuration)

Plan: 0 to add, 0 to change, 1 to destroy.
```

A `removed` block says "I took this out on purpose", but on its own it isn't a safety switch. With no `lifecycle` block inside it, the plan was the same:

```hcl
removed {
  from = local_file.legacy
}
```

```text
Plan: 0 to add, 0 to change, 1 to destroy.
```

The [removed block reference](https://developer.hashicorp.com/terraform/language/block/removed) lists `lifecycle` as required, yet Terraform 1.17.2 accepted the block without it and didn't warn. It took the default, which the same page says is to destroy. The part that matters is `destroy = false`:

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

<figure>
  <video controls muted loop playsinline preload="metadata" width="1356" height="726" poster="/media/terraform-removed-import/demo-poster.png">
    <source src="/media/terraform-removed-import/demo.mp4" type="video/mp4" />
  </video>
  <figcaption>The same removed block planned twice: without a lifecycle block it plans a destroy, with destroy = false it doesn't. The commands ran for real on the test machine; the typing is animated and the plan output is filtered with grep.</figcaption>
</figure>

I applied it. The result was `Apply complete! Resources: 0 added, 0 changed, 0 destroyed.`, `terraform state list` showed three resources (`keep`, `old_name`, `r`) and `ls out` still listed `keep.txt`, `legacy.txt` and `renamed.txt`.

The next plan said `No changes.` and exited 0 with `-detailed-exitcode`, with the `removed` block still in the file. I deleted the block and planned again. Same result, exit 0. So in this test the block wasn't needed after the apply, but leaving it for a while costs nothing and tells reviewers why the resource disappeared.

Three mistakes fail the plan with exit 1 before anything changes:

- Leave the `resource "local_file" "legacy"` block in place next to its `removed` block and you get `Error: Removed resource still exists`.
- Point `from` at one instance, such as `local_file.worker[1]`, and you get `Error: Resource instance keys not allowed`. The address has to be the whole resource.
- Keep an output that still reads `local_file.legacy.filename` and both `terraform validate` and `terraform plan` stop with `Error: Reference to undeclared resource`. HashiCorp's [remove-from-state steps](https://developer.hashicorp.com/terraform/language/state/remove) tell you to delete those references and use `validate` to find them. That worked as described.

## Retire a whole module the same way

`from` also takes a module address. I made a small local module with two files, applied it, and then deleted the `module "files"` block. The plan wanted both files gone:

```text
  # module.files.local_file.a will be destroyed
  # module.files.local_file.b will be destroyed
Plan: 0 to add, 0 to change, 2 to destroy.
```

Those lines are trimmed from a longer plan that also lists every attribute. With this block instead:

```hcl
removed {
  from = module.files

  lifecycle {
    destroy = false
  }
}
```

the plan listed both resources as `will no longer be managed by Terraform, but will not be destroyed` and ended with `Plan: 0 to add, 0 to change, 0 to destroy.` After the apply, `terraform state list` printed nothing at all and `ls out` still showed `module-a.txt` and `module-b.txt`. One block covered every resource inside the module. I didn't try nested modules or a module called with `count`.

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

To be straight about the trade-off: `state mv` changes state right now, before anyone reviews it. In the [moved blocks post](/posts/terraform-moved-block-module-count-to-for-each/) a `moved` block did the same job as a plannable change. For a plain rename in shared code I'd still reach for `moved`, and keep `state mv` for one-off repairs.

## Why state rm is not the same as removed

I also tried the older command, with the config untouched:

```bash
terraform state rm local_file.keep
```

```text
Removed local_file.keep
Successfully removed 1 resource instance(s).
```

Because the resource block was still there, the next plan was `Plan: 1 to add, 0 to change, 0 to destroy.` and wanted to create `keep` again. I didn't apply it. `state rm` only edits state, so you also have to delete the block yourself or Terraform will try to bring the resource back. `removed` puts both halves in one change that shows up in a plan.

## Adopt a resource: the import block

`local_file` can't be imported at all. Planning an `import` block for it failed:

```text
Error: Resource Import Not Implemented

This resource does not support import. Please contact the provider developer
for additional information.
```

So for the import tests I used `random_id`, which does support it. Treat it as a stand-in. A random ID isn't a remote object, so there's nothing that can be missing or different; real resources have more ways to fail.

First I made Terraform lose track of it with `terraform state rm random_id.r`. The resource block was still in the config, so the plan wanted a brand-new one, with the ID as `(known after apply)`:

```text
Plan: 1 to add, 0 to change, 0 to destroy.
```

That's what lost state looks like: Terraform doesn't know the object exists. Before I removed it, the state held the ID `tmqVcg`, which is the provider's import ID for this resource, so I added:

```hcl
import {
  to = random_id.r
  id = "tmqVcg"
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

For several instances, `import` takes `for_each` (added in 1.7, per the [v1.7 changelog](https://github.com/hashicorp/terraform/blob/v1.7/CHANGELOG.md)). I applied a `random_id.env` with `for_each = toset(["dev", "prod"])`, removed both instances from state, and put their two IDs in a local map named `existing_ids`:

```hcl
import {
  for_each = local.existing_ids
  to       = random_id.env[each.key]
  id       = each.value
}
```

```text
Plan: 2 to import, 0 to add, 0 to change, 0 to destroy.
Apply complete! Resources: 2 imported, 0 added, 0 changed, 0 destroyed.
```

Those two lines come from the plan and the apply. The plan after that said `No changes.` with exit 0.

### Let Terraform write the resource block

If you don't have the block yet, give Terraform a config with only the provider requirement and the `import` block, then plan with `-generate-config-out`:

```bash
terraform plan -no-color -generate-config-out=generated.tf
```

It printed `Plan: 1 to import, 0 to add, 0 to change, 0 to destroy.` and a warning that config generation is experimental. The file it wrote:

```hcl
# __generated__ by Terraform from "tmqVcg"
resource "random_id" "r" {
  byte_length = 4
  keepers     = null
  prefix      = null
}
```

Running the same command a second time, with `generated.tf` already there, failed with exit 1:

```text
Error: Target generated file already exists

Terraform can only write generated config into a new file. Either choose a
different target location or move all existing configuration out of the
target file, delete it and try again.
```

So the flag never overwrites or appends. For a four-line resource the output is fine. For anything bigger the [generating configuration page](https://developer.hashicorp.com/terraform/language/import/generating-configuration) treats it as a template to edit, and I only checked it for this one resource type.

## What I'd use when

![Table of six changes and what Terraform 1.17.2 said. Deleting the resource block and a removed block with no lifecycle block both planned 1 to destroy. A removed block with destroy = false planned 0 to destroy and kept the file. state rm and state mv edit state at once without a plan; after state rm the next plan wanted to add the resource again, after state mv it said No changes. An import block planned 1 to import, then No changes.](/media/terraform-removed-import/state-moves.svg)

- Stop managing, keep the thing: `removed` with `destroy = false`. Always write the `lifecycle` block, because leaving it out destroys the resource. It works for a whole module too.
- Adopt something that exists: an `import` block, with `for_each` for many instances and `-generate-config-out` as a first draft if you have no code yet.
- Rename or move inside your own code: a `moved` block.
- A one-off fix to state where you can't change the config: `state mv` or `state rm`, with `-dry-run` first and a backup you've checked.

Version note, from HashiCorp's changelogs and not from my run: `import` blocks arrived in 1.5, and `removed` blocks and `import` with `for_each` in 1.7. I only ran 1.17.2. If a module depends on them, its `required_version` should say so; the [version constraint checker](/tools/terraform-version-constraint-checker/) shows which releases a constraint like `>= 1.7` lets in.

## Reproduce it

Everything above came from one script in the evidence folder. It needs the Terraform binary and downloads the two providers on `init`. Each run creates new random IDs, so your `tmqVcg` will differ, and the order of the `Refreshing state` lines changes from run to run.

```bash
./run.sh
cat recorded/12-plan-removed-keep.txt
```
