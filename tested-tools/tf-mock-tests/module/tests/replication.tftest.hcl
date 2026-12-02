mock_provider "azurerm" {
  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id = "11111111-1111-1111-1111-111111111111"
    }
  }
}

variables {
  name = "demo"
}

run "zrs_is_passed_through" {
  command = plan

  variables {
    replication = "ZRS"
  }

  assert {
    condition     = azurerm_storage_account.this.account_replication_type == "ZRS"
    error_message = "replication should follow the variable"
  }
}

run "grs_is_passed_through" {
  command = plan

  variables {
    replication = "GRS"
  }

  assert {
    condition     = azurerm_storage_account.this.account_replication_type == "GRS"
    error_message = "replication should follow the variable"
  }
}
