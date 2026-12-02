mock_provider "azurerm" {}

variables {
  name = "demo"
}

run "mock_without_mock_data" {
  command = apply

  assert {
    condition     = output.storage_id != ""
    error_message = "empty"
  }
}
