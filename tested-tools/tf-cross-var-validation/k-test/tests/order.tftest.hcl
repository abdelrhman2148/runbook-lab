run "max_below_min_is_rejected" {
  command = plan

  variables {
    min_size = 4
    max_size = 2
  }

  expect_failures = [var.max_size]
}

run "valid_range_passes" {
  command = plan

  variables {
    min_size = 2
    max_size = 5
  }

  assert {
    condition     = output.range == "2-5"
    error_message = "range output is wrong"
  }
}
