targetScope = 'subscription'

@allowed([
  'Monthly'
  'Quarterly'
  'Annually'
])
param timeGrain string = 'Monthly'

@allowed([
  'EqualTo'
  'GreaterThan'
  'GreaterThanOrEqualTo'
])
param operator string = 'GreaterThanOrEqualTo'

@minValue(1)
@maxValue(1000)
param threshold int = 80

param contactEmails array

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: 'monthly-cost-cap'
  properties: {
    category: 'Cost'
    amount: 200
    timeGrain: timeGrain
    timePeriod: {
      startDate: '2027-01-01'
    }
    notifications: {
      actual80: {
        enabled: true
        operator: operator
        threshold: threshold
        contactEmails: contactEmails
      }
    }
  }
}
