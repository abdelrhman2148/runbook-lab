variable "lo" {
  default = 5
}

variable "hi" {
  default = 1

  validation {
    condition     = var.hi > var.lo
    error_message = "hi must be above lo."
  }

  validation {
    condition     = var.hi > 10
    error_message = "hi must be above 10."
  }
}
