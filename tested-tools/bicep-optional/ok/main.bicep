@description('Storage account name prefix')
param namePrefix string = 'stdemo'

param location string = resourceGroup().location

@description('Optional: only create a diagnostics container when true')
param enableLogsContainer bool = false

@description('Optional settings object; the caller may leave out any property')
param options {
  minTlsVersion: string?
  sku: string?
  tags: object?
}?

var sku = options.?sku ?? 'Standard_LRS'
var minTls = options.?minTlsVersion ?? 'TLS1_2'

resource sa 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: '${namePrefix}${uniqueString(resourceGroup().id)}'
  location: location
  kind: 'StorageV2'
  sku: {
    name: sku
  }
  tags: options.?tags ?? {}
  properties: {
    minimumTlsVersion: minTls
    allowBlobPublicAccess: false
  }
}

resource blobSvc 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: sa
  name: 'default'
}

resource logs 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = if (enableLogsContainer) {
  parent: blobSvc
  name: 'logs'
}

output logsContainerId string = enableLogsContainer ? logs.id : 'not-created'
