variable "user" {
  type = string
}

variable "short" {
  type      = string
  sensitive = true

  validation {
    condition     = length(var.short) > length(var.user)
    error_message = "short is ${var.short}, user is ${var.user}"
  }
}
