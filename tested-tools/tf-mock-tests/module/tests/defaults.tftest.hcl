# Offline tests: the azurerm provider is mocked, so no subscription or login is needed.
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

variables {
  name = "demo"
}

# Plan only: asserts on values that are known at plan time.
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

  assert {
    condition     = azurerm_storage_account.this.account_replication_type == "LRS"
    error_message = "default replication should be LRS"
  }
}

# Apply (against the mock): computed values now exist, using the defaults above.
run "name_taken_from_the_id" {
  command = apply

  assert {
    condition     = output.storage_account_name_from_id == "stdemo"
    error_message = "name parsed from the resource ID is wrong"
  }
}

# A plan run after an apply run sees the state the apply run left behind.
run "id_is_known_after_apply" {
  command = plan

  assert {
    condition     = azurerm_storage_account.this.id != ""
    error_message = "id should be known"
  }
}

# A bad variable value is the expected result here.
run "rejects_unknown_replication" {
  command = plan

  variables {
    replication = "RAGRS"
  }

  expect_failures = [var.replication]
}

# Override a resource's computed value for the plan phase too.
run "override_visible_during_plan" {
  command = plan

  override_resource {
    target          = azurerm_storage_account.this
    override_during = plan
    values = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemo"
    }
  }

  assert {
    condition     = output.storage_account_name_from_id == "stdemo"
    error_message = "name parsed from the overridden ID is wrong"
  }
}
