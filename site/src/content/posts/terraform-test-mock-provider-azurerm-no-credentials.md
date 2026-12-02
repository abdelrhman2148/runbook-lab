---
title: "terraform test with mock_provider: azurerm tests, no credentials"
description: "Test an azurerm module with terraform test and mock_provider, no Azure login. The seven errors I hit, how to fix each, and what a mock can't tell you."
pubDate: 2026-12-16
tags: [terraform, testing, azure]
draft: true
products: [terraform-baseline-pack, secure-defaults-free, devops-template-kits-bundle]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox, no Azure subscription, no ARM_* credentials set"
  versions: ["Terraform 1.17.2", "hashicorp/azurerm 4.81.0"]
  evidence: tf-mock-tests
  notTested: "Anything against real Azure: no plan or apply was ever run with a real provider configuration, so I can't say the module deploys or that real attribute values match my mock defaults. Also not tested: mock data files (mock_provider with source), provider aliases, other providers, modules called from tests, JUnit output and CI. The tests check my configuration against the azurerm schema and my own assertions, not Azure's behavior. Version history (mock_provider arriving in 1.7) comes from HashiCorp's release notes, not from my run."
---

`terraform test` can run a module without touching a cloud, if you replace the provider with `mock_provider`. For azurerm that means no subscription, no login and no service principal. The catch is that the mock invents values, and some of them break things in ways that aren't obvious until you hit them.

I wrote a small azurerm module (resource group, storage account, key vault), tested it with a mocked provider, and kept every error I ran into. There are seven below.

## What `init` still needs

Offline here means no Azure credentials, not no internet. `terraform init` downloaded `hashicorp/azurerm` 4.81.0 from the registry, and the `.terraform` directory ended up at 234 MB. After that, `terraform test` took 0.8 seconds for the whole suite. I never set an `ARM_*` variable.

## The module

The part that matters is a storage account locked down by default, a variable with a validation rule, and two things that read computed values:

```hcl
variable "replication" {
  type    = string
  default = "LRS"
  validation {
    condition     = contains(["LRS", "ZRS", "GRS"], var.replication)
    error_message = "replication must be LRS, ZRS or GRS."
  }
}

resource "azurerm_storage_account" "this" {
  name                          = "st${var.name}"
  resource_group_name           = azurerm_resource_group.this.name
  location                      = azurerm_resource_group.this.location
  account_tier                  = "Standard"
  account_replication_type      = var.replication
  min_tls_version               = "TLS1_2"
  public_network_access_enabled = false
}

data "azurerm_client_config" "current" {}

resource "azurerm_key_vault" "this" {
  name                = "kv-${var.name}"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  tenant_id           = data.azurerm_client_config.current.tenant_id
  sku_name            = "standard"
}

output "storage_account_name_from_id" {
  value = split("/", azurerm_storage_account.this.id)[8]
}
```

That last output is deliberately a bit fragile. Parsing a resource ID is a real thing people do, and it's what exposes the mock's behavior.

## Error 1: no mock at all

A test file with no `mock_provider`, just `command = plan`:

```text
Error: Invalid provider configuration

Provider "registry.terraform.io/hashicorp/azurerm" requires explicit
configuration. Add a provider block to the root module and configure the
provider's required arguments as described in the provider documentation.

[...]
The argument "features" is required, but no definition was found.
```

That's the real provider asking for its configuration. The mock makes the question go away.

## The suite that passes

`tests/defaults.tftest.hcl` starts like this:

```hcl
mock_provider "azurerm" {
  mock_resource "azurerm_storage_account" {
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemo"
    }
  }

  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id = "11111111-1111-1111-1111-111111111111"
    }
  }
}
```

Each of those two blocks exists because of an error below. The runs after it:

```hcl
run "secure_defaults" {
  command = plan

  assert {
    condition     = azurerm_storage_account.this.min_tls_version == "TLS1_2"
    error_message = "min_tls_version should be TLS1_2"
  }
  assert {
    condition     = azurerm_storage_account.this.public_network_access_enabled == false
    error_message = "public network access should be off"
  }
}

run "rejects_unknown_replication" {
  command = plan
  variables { replication = "RAGRS" }
  expect_failures = [var.replication]
}
```

Plus a second file that checks `ZRS` and `GRS` pass through. The final line of `terraform test`:

```text
Success! 7 passed, 0 failed.
```

## Error 2: a mocked data source breaks a UUID check

My first mock was just `mock_provider "azurerm" {}`. The apply run failed:

```text
Error: expected "tenant_id" to be a valid UUID, got tjzsvxwk

  with azurerm_key_vault.this,
  on main.tf line 46, in resource "azurerm_key_vault" "this":
  46:   tenant_id           = data.azurerm_client_config.current.tenant_id
```

An unconfigured mock fills strings with random eight-character values. `azurerm_key_vault` checks that `tenant_id` is a UUID, so the made-up one fails. The `mock_data` block with a real-looking `tenant_id` is the fix.

## Error 3: a random ID that you then try to parse

With the data source fixed but no default for the storage account, the output that splits the ID blew up:

```text
Error: Invalid index

  on main.tf line 51, in output "storage_account_name_from_id":
  51:   value = split("/", azurerm_storage_account.this.id)[8]
    ├────────────────
    │ azurerm_storage_account.this.id is "69jorw72"
```

The mock handed back `69jorw72` as the resource ID, which has one segment, not nine. The `mock_resource` default with a properly shaped ID fixes it, and the test `name_taken_from_the_id` then passes. This is the general rule: anything your code does with a computed value (splitting or parsing it) needs a mock default that looks like the real thing.

## Error 4: asserting on a computed value in a plan run

```hcl
run "assert_on_computed_value_in_plan" {
  command = plan
  assert {
    condition     = azurerm_storage_account.this.id != ""
    error_message = "id empty"
  }
}
```

```text
Error: Unknown condition value
[...]
Either remove this value from your condition, or execute an `apply` command
from this `run` block. Alternatively, if there is an override for this value,
you can make it available during the plan phase by setting `override_during =
plan` in the `override_` block.
```

Even with a mock default, the ID isn't known during a plan. I found three ways around it, all in the suite:

- assert on values you set yourself, like `min_tls_version`, in plan runs (the `secure_defaults` run);
- put an `apply` run first, because later runs in the same file see the state it leaves, so the `id_is_known_after_apply` plan run passes;
- or use `override_resource` with `override_during = plan`, which is what `override_visible_during_plan` does.

## Error 5: the provider's own validation still runs

I passed `name = "DEMO-Bad_Name"` and got, from the provider and not from my code:

```text
Error: name ("stDEMO-Bad_Name") can only consist of lowercase letters and numbers, and must be between 3 and 24 characters long
```

and a second error from the key vault's name rule. That's useful: a mocked run catches invalid argument values against the real schema without credentials. An invalid `min_tls_version` (`TLS1_5`) was rejected the same way: `expected min_tls_version to be one of ["TLS1_0" "TLS1_1" "TLS1_2"], got TLS1_5`.

## Error 6: `expect_failures` doesn't catch that one

I tried to write a passing test for the bad name:

```hcl
expect_failures = [azurerm_storage_account.this]
```

It didn't. Terraform printed both provider errors and then:

```text
Error: Missing expected failure

The checkable object, azurerm_storage_account.this, was expected to report an
error but did not.
```

In my runs `expect_failures` worked for the variable validation (`var.replication`) and not for a provider schema error. So if you want a rejection you can test, write it as a `validation` block or a `precondition` in your own code. Without `expect_failures`, even the variable case fails the run with `Invalid value for variable`, as you'd expect.

## Error 7: reading a failing assertion

Here's what a failing assertion looks like. The test expected `LRS` and the module got `GRS`:

```text
Error: Test assertion failed
[...]
    │ Diff:
    │ --- actual
    │ +++ expected
    │ - "GRS"
    │ + "LRS"

expected LRS but the module was given GRS
```

Your own `error_message` comes last, so make it say what you expected and what you got.

## Do the tests catch anything?

A suite that always passes proves nothing, so I broke the module on purpose, `TLS1_0` and `public_network_access_enabled = true`, and ran the same tests:

```text
Failure! 6 passed, 1 failed.
```

`secure_defaults` reported both of my assertions, with the `TLS1_0` and `true` values. The other six runs still passed.

## What a mock can't tell you

The tests check three things: that the configuration is accepted by the azurerm schema, that your own logic does what you think, and that the plan contains the values you assert on. They know nothing about what Azure would do. The storage account ID in my suite is whatever I typed into the mock, so a test built on it proves my parsing works on my string.

## Reproduce it

Everything above came from one script. It needs the Terraform binary and an internet connection for the provider download, and no Azure account.

```bash
./run.sh
cat recorded/10-test-suite.txt
```
