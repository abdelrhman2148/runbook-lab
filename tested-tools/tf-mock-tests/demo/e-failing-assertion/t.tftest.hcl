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

run "default_should_be_lrs_but_grs_passed" {
  command = plan

  variables {
    replication = "GRS"
  }

  assert {
    condition     = azurerm_storage_account.this.account_replication_type == "LRS"
    error_message = "expected LRS but the module was given ${var.replication}"
  }
}
