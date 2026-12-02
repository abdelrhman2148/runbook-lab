targetScope = 'subscription'

@description('Budget name, unique within the subscription')
param budgetName string = 'monthly-cost-cap'

@description('Monthly amount in the billing currency')
@minValue(1)
param amount int

@description('First day of a month, YYYY-MM-DD')
param startDate string

@description('Who gets the emails (at least one)')
@minLength(1)
param contactEmails array

@description('Percent-of-budget thresholds for actual cost')
param actualThresholds array = [
  50
  80
  100
]

@description('Percent-of-budget threshold for the forecast alert')
@minValue(1)
@maxValue(1000)
param forecastThreshold int = 100

@description('Optional action group resource IDs (subscription and resource group scope only)')
param actionGroupIds array = []

var actualNotifications = toObject(actualThresholds, t => 'actual${t}', t => {
  enabled: true
  operator: 'GreaterThanOrEqualTo'
  threshold: t
  thresholdType: 'Actual'
  contactEmails: contactEmails
  contactGroups: actionGroupIds
})

var forecastNotification = {
  forecast: {
    enabled: true
    operator: 'GreaterThanOrEqualTo'
    threshold: forecastThreshold
    thresholdType: 'Forecasted'
    contactEmails: contactEmails
    contactGroups: actionGroupIds
  }
}

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: budgetName
  properties: {
    category: 'Cost'
    amount: amount
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: startDate
    }
    notifications: union(actualNotifications, forecastNotification)
  }
}

output budgetId string = budget.id
