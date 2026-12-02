variable "n" {
  type    = string
  default = "bye"
}

resource "terraform_data" "x" {
  input = "hi"
}

resource "terraform_data" "y" {
  input = var.n

  lifecycle {
    precondition {
      condition     = var.n == terraform_data.x.output
      error_message = "n must match."
    }
  }
}
