resource "terraform_data" "x" {
  input = "hi"
}

variable "n" {
  type    = string
  default = "bye"

  validation {
    condition     = var.n == terraform_data.x.output
    error_message = "n must match."
  }
}
