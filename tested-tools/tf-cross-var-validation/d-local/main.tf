locals {
  limit = 3
}

variable "n" {
  type    = number
  default = 5

  validation {
    condition     = var.n < local.limit
    error_message = "n must be below the limit."
  }
}
