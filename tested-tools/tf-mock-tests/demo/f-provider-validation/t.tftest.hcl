mock_provider "azurerm" {
  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id = "11111111-1111-1111-1111-111111111111"
    }
  }
}

# No expect_failures here: this shows the raw error a bad value produces.
run "bad_account_name" {
  command = plan

  variables {
    name = "DEMO-Bad_Name"
  }
}
