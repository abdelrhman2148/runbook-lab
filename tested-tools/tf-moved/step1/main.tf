terraform {
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "~> 2.5"
    }
  }
}

resource "local_file" "app_config" {
  filename = "${path.module}/out/app.conf"
  content  = "port=8080\n"
}

resource "local_file" "worker" {
  count    = 2
  filename = "${path.module}/out/worker-${count.index}.conf"
  content  = "worker=${count.index}\n"
}
