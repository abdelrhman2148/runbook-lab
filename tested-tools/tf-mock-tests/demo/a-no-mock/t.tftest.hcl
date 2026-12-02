variables {
  name = "demo"
}

run "no_mock" {
  command = plan

  assert {
    condition     = azurerm_storage_account.this.min_tls_version == "TLS1_2"
    error_message = "TLS"
  }
}
