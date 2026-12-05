using './main.bicep'

param timeGrain = 'Weekly'
param operator = 'Greater'
param threshold = 5000
param contactEmails = [
  'ops@example.com'
]
