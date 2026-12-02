---
title: "Terraform moved blocks: into a module, count to for_each"
description: "Refactor Terraform without destroying anything: move a resource into a module and switch count to for_each with moved blocks. Plans compared with and without."
pubDate: 2026-12-02
tags: [terraform, refactoring, state]
products: [terraform-baseline-pack, secure-defaults-free, devops-template-kits-bundle]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox, local filesystem backend, no cloud account"
  versions: ["Terraform 1.17.2", "hashicorp/local provider 2.9.1"]
  evidence: terraform-moved-blocks
  notTested: "A real cloud provider (azurerm, aws), remote state backends, and state locking. The moved-block mechanics are provider-independent, but check your own plan before applying."
---

Rename a resource, wrap it in a module, or flip `count` to `for_each`, and the next `terraform plan` wants to destroy and recreate it. Terraform can't tell you meant the same object. The old address is gone and a new one showed up, so it plans a delete and a create.

With a local file that's a shrug. With a database or a VNet it's an incident. The fix is a `moved` block, and I ran both versions so you can see the plan with and without it.

## The starting point

One config file at the root and two workers made with `count`:

```hcl
resource "local_file" "app_config" {
  filename = "${path.module}/out/app.conf"
  content  = "port=8080\n"
}

resource "local_file" "worker" {
  count    = 2
  filename = "${path.module}/out/worker-${count.index}.conf"
  content  = "worker=${count.index}\n"
}
```

`terraform apply` ended with:

```text
Apply complete! Resources: 3 added, 0 changed, 0 destroyed.
```

## The refactor

I made two changes. `app_config` moved into `modules/app/` and gets called as `module "app"`. The workers switched from `count` to `for_each`, keyed by name (`primary`, `replica`) instead of by index.

```hcl
module "app" {
  source = "./modules/app"
}

locals {
  workers = {
    primary = 0
    replica = 1
  }
}

resource "local_file" "worker" {
  for_each = local.workers
  filename = "${path.module}/out/worker-${each.value}.conf"
  content  = "worker=${each.value}\n"
}
```

I deliberately kept the file names and contents identical (that's why the map values are 0 and 1). The only thing that changes is the Terraform address. That matters later, when you're reading the plan and need to know that any difference is about addresses and not about behavior.

## Without moved blocks

I ran `terraform plan` against the existing state with only the refactor above:

```text
  # local_file.app_config will be destroyed
  # (because local_file.app_config is not in configuration)
  # local_file.worker[0] will be destroyed
  # (because resource does not use count)
  # local_file.worker[1] will be destroyed
  # (because resource does not use count)
  # local_file.worker["primary"] will be created
  # local_file.worker["replica"] will be created
  # module.app.local_file.app_config will be created

Plan: 3 to add, 0 to change, 3 to destroy.
```

The list is trimmed to the headline lines, and the full output is in the [evidence folder](/evidence/terraform-moved-blocks/). Three things destroyed, three created, and the files on disk are the same ones.

## With moved blocks

Add a file such as `moved.tf` that says the old and new addresses are the same object:

```hcl
moved {
  from = local_file.app_config
  to   = module.app.local_file.app_config
}

moved {
  from = local_file.worker[0]
  to   = local_file.worker["primary"]
}

moved {
  from = local_file.worker[1]
  to   = local_file.worker["replica"]
}
```

Now `terraform plan` says:

```text
  # local_file.worker[0] has moved to local_file.worker["primary"]
  # local_file.worker[1] has moved to local_file.worker["replica"]
  # local_file.app_config has moved to module.app.local_file.app_config

Plan: 0 to add, 0 to change, 0 to destroy.
```

`terraform apply` finished with `Apply complete! Resources: 0 added, 0 changed, 0 destroyed.` A second plan said `No changes. Your infrastructure matches the configuration.` and exited 0 with `-detailed-exitcode`.

The resource IDs in state didn't change either. `worker[0]` had ID `1e99b877...` before and `worker["primary"]` has the same one after. `terraform state list` shows the new addresses:

```text
local_file.worker["primary"]
local_file.worker["replica"]
module.app.local_file.app_config
```

## Things to watch

Read the plan for the words "has moved", and treat `0 to destroy` as the check that matters. If you see a destroy, stop.

Match the old key exactly. `count` instances are numbers (`worker[0]`), `for_each` instances are strings (`worker["primary"]`), and you need one `moved` block per instance. It's tedious with a big count, but a missed one shows up in the plan as a destroy and a create, so you'll catch it.

Don't mix a move with a behavior change. If `filename` or `content` changes in the same commit, the plan shows an in-place change or a replacement on top of the move, and you can no longer tell at a glance whether the move worked. Do the refactor first, change behavior in the next commit.

Keep the `moved` blocks as long as anyone might still apply against older state, for example if other teams consume your module. When it's safe to delete them is covered in Terraform's docs for your version, so check there.

And if the code is shared, I'd pick `moved` over `terraform state mv`. The block gets reviewed in a pull request and replays in every environment on its next plan. A `state mv` is a manual step that somebody has to remember to run in each one.

## Reproduce it

Everything above came from one script in the evidence folder. It needs only the Terraform binary and downloads the `local` provider on `init`.

```bash
./run.sh
cat recorded/06-plan-with-moved.txt
```
