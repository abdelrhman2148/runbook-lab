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

run "id_is_a_random_string" {
  command = apply

  assert {
    condition     = output.storage_account_name_from_id == "stdemo"
    error_message = "name"
  }
}
