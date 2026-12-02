moved {
  from = local_file.app_config
  to   = module.app.local_file.app_config
}

moved {
  from = local_file.worker[0]
  to   = local_file.worker["primary"]
}

moved {
  from = local_file.worker[1]
  to   = local_file.worker["replica"]
}
