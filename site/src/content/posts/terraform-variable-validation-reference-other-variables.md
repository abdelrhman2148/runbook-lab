---
title: "Terraform variable validation that references other variables"
description: "Cross-variable validation needs Terraform 1.9. What the errors look like, why null breaks it, and why a resource reference can pass plan and fail after apply."
pubDate: 2026-12-19
tags: [terraform, variables, validation]
draft: true
products: [terraform-baseline-pack, secure-defaults-free, devops-template-kits-bundle]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox, local state, no cloud account, no providers beyond the built-in terraform_data"
  versions: ["Terraform 1.17.2", "Terraform 1.8.5 (only for the pre-1.9 error)"]
  evidence: tf-cross-var-validation
  notTested: "Validation rules that read provider data sources (for example a list of valid regions), which need a real provider and credentials. Also not tested: validation inside a child module fed by an unknown value from the caller, optional() object attributes, collections, and any version between 1.9 and 1.17.2. terraform_data stands in for a real resource, so which real attributes are known at plan time is not covered. The 1.9 introduction date comes from HashiCorp's release notes, not from my run."
---

A common Terraform question is how to make one variable's validation depend on another. You have a minimum and a maximum, or a flag and the value it makes mandatory, and the rule only makes sense across both.

It works, on one condition: Terraform 1.9 or newer. I ran it on 1.17.2 and found four places where the behavior isn't what the one-line example suggests.

## The basic rule

```hcl
variable "min_size" {
  type    = number
  default = 2
}

variable "max_size" {
  type    = number
  default = 5

  validation {
    condition     = var.max_size >= var.min_size
    error_message = "max_size must be greater than or equal to min_size."
  }
}
```

With the defaults, `terraform plan` was clean. With `-var max_size=1`:

```text
Error: Invalid value for variable

  on main.tf line 5:
   5: variable "max_size" {
    ├────────────────
    │ var.max_size is 1
    │ var.min_size is 2

max_size must be greater than or equal to min_size.

This was checked by the validation rule at main.tf:8,3-13.
```

The error lists both values, which helps. It also always blames the variable that holds the rule. When I left `max_size` alone and raised `min_size` to 9, the error still pointed at `max_size`, with `var.max_size is 5` and `var.min_size is 9`. Word the message so it doesn't read as "max_size is wrong".

## On Terraform 1.8.5 it doesn't load at all

The same file on 1.8.5 failed before planning:

```text
Error: Invalid reference in variable validation

  on main.tf line 9, in variable "max_size":
   9:     condition     = var.max_size >= var.min_size

The condition for variable "max_size" can only refer to the variable itself,
using var.max_size.
```

HashiCorp's 1.9.0 release notes say that's when validation rules gained the ability to refer to other objects in the module. If anyone runs your module on an older version, that's the error they'll see, so add `required_version = ">= 1.9"`. I didn't test versions between 1.9 and 1.17.2.

## Surprise 1: null in an optional variable

Optional numeric inputs often default to `null`. This rule looks fine and passes `terraform validate`:

```hcl
variable "burst_max" {
  type    = number
  default = null

  validation {
    condition     = var.burst_max > var.max_size
    error_message = "burst_max must be greater than max_size."
  }
}
```

`terraform validate` printed `Success! The configuration is valid.` and `terraform plan` with the default failed:

```text
Error: Operation failed

  on main.tf line 11, in variable "burst_max":
  11:     condition     = var.burst_max > var.max_size
    ├────────────────
    │ var.burst_max is null
    │ var.max_size is 5

Error during operation: argument must not be null.
```

Note that it isn't the "Invalid value for variable" error from your own message. Guard the null:

```hcl
condition = var.burst_max == null || var.burst_max > var.max_size
```

With that, the default plan was clean (`No changes.`), and `-var burst_max=3` produced the normal "burst_max must be greater than max_size." error. So `||` skipped the right-hand side when the left was true.

## Surprise 2: two rules that reference each other

I put a rule on `a` that mentions `b` and a rule on `b` that mentions `a`:

```text
Error: Cycle:
  var.a (validation)
  var.b (validation)
```

Put the rule on one variable only. Locals are fine to reference. A rule `var.n < local.limit` passed with `n = 1` and failed with `n = 5`, printing `local.limit is 3` in the error.

## Surprise 3: sensitive values and error messages

If the variable is `sensitive = true` and you interpolate it into `error_message`, Terraform won't show the message. It printed:

```text
The error message included a sensitive value, so it will not be displayed.
```

followed by a second error, "Error message refers to sensitive values", which says you can use `nonsensitive()` if the message wouldn't reveal the secret. I didn't try `nonsensitive()`. Also, I used `SECRETVAL` as the test value, and it was not printed anywhere in the output.

Two failing rules on the same variable both get reported, as two separate errors.

## Surprise 4: a resource attribute that isn't known yet

Since 1.9 you can reference a resource too. I used `terraform_data`, which is built in:

```hcl
resource "terraform_data" "x" {
  input = "hi"
}

variable "n" {
  type    = string
  default = "bye"

  validation {
    condition     = var.n == terraform_data.x.output
    error_message = "n must match."
  }
}
```

`n` is `"bye"` and `x.output` will be `"hi"`, so this should fail. `terraform plan` didn't fail. It showed `Plan: 1 to add, 0 to change, 0 to destroy.` and exit code 0, because `output` isn't known until the resource exists, and Terraform doesn't complain about a rule it can't evaluate yet.

`terraform apply` then did this:

```text
terraform_data.x: Creating...
terraform_data.x: Creation complete after 0s [id=eaa071bd-fab8-9fc6-2630-ce477bc77975]

Error: Invalid value for variable
[...]
    │ terraform_data.x.output is "hi"
    │ var.n is "bye"

n must match.
```

It created the resource and then failed, exit code 1. `terraform state list` afterwards showed `terraform_data.x`. The next `terraform plan` failed with the same error, now at plan time, because the value was known.

Two blog posts I read while checking this (Spacelift's and Ned in the Cloud's) describe the skipped plan-time check as well. What I can add is the recorded sequence: green plan, partial apply, red from then on. If you validate against something computed by a resource, someone will see a green plan and a half-applied run.

A `lifecycle { precondition }` on a resource that uses the value did not help with that in my test. The plan was green again, and the apply created `x` and then stopped with `Error: Resource precondition failed`. What it did buy is that the resource holding the precondition (`y`) was never created. The state held only `x`.

A `check` block is the soft version. It printed `Warning: Check block assertion failed` and exited 0, so it can't block anything.

So the rule I'd follow: reference other variables and locals freely, and don't use computed resource attributes in a variable validation if a half-applied run would hurt.

## Testing the rule

`terraform test` can check the rule without applying anything:

```hcl
run "max_below_min_is_rejected" {
  command = plan
  variables {
    min_size = 4
    max_size = 2
  }
  expect_failures = [var.max_size]
}
```

Together with a second run that passes valid values, the result was `Success! 2 passed, 0 failed.`

## What I tested

Everything above ran on Terraform 1.17.2 with local state and no cloud account, except the older-version error, which came from 1.8.5. Each case has its own folder and recorded output.

## Reproduce it

```bash
./run.sh
cat recorded/41-resource-ref-apply.txt
```

It needs the Terraform 1.17.2 binary, and 1.8.5 for the old-version check.
