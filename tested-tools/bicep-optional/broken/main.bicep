param enableLogsContainer bool = false
param unusedThing string = 'x'
param options {
  sku: string?
}?

resource sa 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'stdemo12345'
  location: 'westeurope'
  kind: 'StorageV2'
  sku: {
    name: options.sku
  }
}

resource logs 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = if (enableLogsContainer) {
  parent: sa
  name: 'default'
}

output logsName string = logs.name
