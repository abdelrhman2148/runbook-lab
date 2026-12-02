targetScope = 'subscription'

param contactEmails array

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: 'monthly-cost-cap'
  properties: {
    category: 'Cost'
    amount: 200
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: '2027-01-15'
    }
    notifications: {
      n1: { enabled: true, operator: 'GreaterThan', threshold: 10, contactEmails: contactEmails }
      n2: { enabled: true, operator: 'GreaterThan', threshold: 20, contactEmails: contactEmails }
      n3: { enabled: true, operator: 'GreaterThan', threshold: 30, contactEmails: contactEmails }
      n4: { enabled: true, operator: 'GreaterThan', threshold: 40, contactEmails: contactEmails }
      n5: { enabled: true, operator: 'GreaterThan', threshold: 50, contactEmails: contactEmails }
      n6: { enabled: true, operator: 'GreaterThan', threshold: 5000, contactEmails: contactEmails }
    }
  }
}
