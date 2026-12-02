variable "a" {
  type    = number
  default = 1

  validation {
    condition     = var.a < var.b
    error_message = "a must be below b."
  }
}

variable "b" {
  type    = number
  default = 2

  validation {
    condition     = var.b > var.a
    error_message = "b must be above a."
  }
}
