terraform {
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "~> 2.5"
    }
  }
}

module "app" {
  source = "./modules/app"
}

locals {
  workers = {
    primary = 0
    replica = 1
  }
}

resource "local_file" "worker" {
  for_each = local.workers
  filename = "${path.module}/out/worker-${each.value}.conf"
  content  = "worker=${each.value}\n"
}
