targetScope = 'subscription'

param contactEmails array

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: 'monthly-cost-cap'
  properties: {
    category: 'Cost'
    amount: 200
    timeGrain: 'Weekly'
    timePeriod: {
      startDate: '2027-01-01'
    }
    notifications: {
      actual80: {
        enabled: true
        operator: 'Greater'
        threshold: 80
        contactEmails: contactEmails
      }
    }
  }
}
