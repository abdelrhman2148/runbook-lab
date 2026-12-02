variable "min_size" {
  type    = number
  default = 2
}

variable "max_size" {
  type    = number
  default = 1
}

check "size_order" {
  assert {
    condition     = var.max_size >= var.min_size
    error_message = "max_size must be greater than or equal to min_size."
  }
}
