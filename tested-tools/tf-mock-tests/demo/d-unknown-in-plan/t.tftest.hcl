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

run "assert_on_computed_value_in_plan" {
  command = plan

  assert {
    condition     = azurerm_storage_account.this.id != ""
    error_message = "id empty"
  }
}
