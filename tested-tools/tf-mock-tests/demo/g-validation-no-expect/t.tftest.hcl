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

run "bad_replication_without_expect_failures" {
  command = plan

  variables {
    replication = "RAGRS"
  }
}
