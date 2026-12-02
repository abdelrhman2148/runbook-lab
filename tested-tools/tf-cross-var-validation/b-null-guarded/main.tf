variable "max_size" {
  type    = number
  default = 5
}

variable "burst_max" {
  type    = number
  default = null

  validation {
    condition     = var.burst_max == null || var.burst_max > var.max_size
    error_message = "burst_max must be greater than max_size."
  }
}

output "burst" { value = var.burst_max }
