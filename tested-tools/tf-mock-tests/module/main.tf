terraform {
  required_version = ">= 1.7"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.0" }
  }
}

variable "name" { type = string }
variable "location" {
  type    = string
  default = "westeurope"
}
variable "replication" {
  type    = string
  default = "LRS"
  validation {
    condition     = contains(["LRS", "ZRS", "GRS"], var.replication)
    error_message = "replication must be LRS, ZRS or GRS."
  }
}

resource "azurerm_resource_group" "this" {
  name     = "rg-${var.name}"
  location = var.location
}

resource "azurerm_storage_account" "this" {
  name                          = "st${var.name}"
  resource_group_name           = azurerm_resource_group.this.name
  location                      = azurerm_resource_group.this.location
  account_tier                  = "Standard"
  account_replication_type      = var.replication
  min_tls_version               = "TLS1_2"
  public_network_access_enabled = false
}

output "storage_id" { value = azurerm_storage_account.this.id }
output "storage_name" { value = azurerm_storage_account.this.name }

data "azurerm_client_config" "current" {}

resource "azurerm_key_vault" "this" {
  name                = "kv-${var.name}"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  tenant_id           = data.azurerm_client_config.current.tenant_id
  sku_name            = "standard"
}

output "storage_account_name_from_id" {
  value = split("/", azurerm_storage_account.this.id)[8]
}
