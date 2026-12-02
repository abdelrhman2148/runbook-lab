mock_provider "azurerm" {
  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id = "11111111-1111-1111-1111-111111111111"
    }
  }
}

run "expect_failures_on_a_resource" {
  command = plan

  variables {
    name = "DEMO-Bad_Name"
  }

  expect_failures = [azurerm_storage_account.this]
}
