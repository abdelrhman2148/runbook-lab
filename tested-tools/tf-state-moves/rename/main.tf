terraform {
  required_providers {
    local  = { source = "hashicorp/local", version = "~> 2.5" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}
resource "local_file" "keep" {
  filename = "${path.module}/out/keep.txt"
  content  = "keep\n"
}
resource "local_file" "legacy" {
  filename = "${path.module}/out/legacy.txt"
  content  = "legacy\n"
}
resource "local_file" "new_name" {
  filename = "${path.module}/out/renamed.txt"
  content  = "renamed\n"
}
resource "random_id" "r" { byte_length = 4 }
