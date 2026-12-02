---
title: "Azure budget alerts in Bicep: what the compiler checks and misses"
description: "A monthly Azure budget with actual and forecast email alerts in Bicep, compiled and snapshotted offline, plus six mistakes and which ones the compiler lets through."
pubDate: 2026-12-12
tags: [azure, bicep, cost]
draft: true
products: [bicep-landing-zone-starter, secure-defaults-free, devops-template-kits-bundle]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox, Bicep CLI only, no Azure subscription or login"
  versions: ["Bicep CLI 0.49.2", "Microsoft.Consumption/budgets 2023-11-01 and 2026-06-01 (types only)"]
  evidence: bicep-budget
  notTested: "Deploying any of this to Azure. I did not test that Azure accepts the budget, that an email arrives, or how long an alert takes. A budget does not stop spending: it only notifies, and what an action group does when called was not tested either. The limits and timings quoted from Microsoft Learn are quoted, not measured."
---

A budget in Azure is an alarm, not a brake. Microsoft's own tutorial says it plainly: when a threshold is crossed, "resources aren't affected, and your consumption isn't stopped." You get an email, and if you wire one up, a call to an action group.

So the useful question isn't whether to define a budget in Bicep, it's how to know the definition is right before a subscription owner finds out it wasn't. I have no Azure subscription on this box, so everything here is compile-time. I'll show what that caught, and more usefully what it didn't.

## What Microsoft Learn says (checked 2 December 2026)

I read these on the day and I'm quoting them, not measuring them:

- The reference page for `Microsoft.Consumption/budgets` lists 2026-06-01 as the latest API version. The Bicep quickstart still uses 2023-11-01. Bicep CLI 0.49.2 had types for both.
- A budget can have up to five notifications.
- The start date must be the first of a month. Past start dates have to fall inside the time grain period. For future dates, the reference page says no more than twelve months ahead and the quickstart says no more than three. The two pages disagree, so keep it near the present.
- Thresholds are percentages of the budget amount.
- Cost data is typically available 8 to 24 hours late, and budgets are evaluated every 24 hours. The tutorial says emails normally go out within an hour of an evaluation. A different page says recipients get them within 24 hours of crossing a threshold.
- `contactGroups` (action groups) only works at subscription and resource group scope.

That last pair of timing claims is why I wouldn't promise anyone a particular delay.

## The template

A handful of parameters, a loop for the actual-cost thresholds, and one forecast alert. The full file is in the evidence folder; this is the core of it:

```bicep
targetScope = 'subscription'

@minValue(1)
param amount int
param startDate string
@minLength(1)
param contactEmails array
param actualThresholds array = [50, 80, 100]
@minValue(1)
@maxValue(1000)
param forecastThreshold int = 100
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
    timePeriod: { startDate: startDate }
    notifications: union(actualNotifications, forecastNotification)
  }
}
```

With a `.bicepparam` file setting `amount = 200`, `startDate = '2027-01-01'` and one email address:

```text
bicep build main.bicep     -> exit code 0, no messages
bicep lint main.bicep      -> exit code 0, no messages
bicep build-params main.bicepparam -> exit code 0
```

The same file built clean with the API version changed to `2026-06-01`. Pointing it at `2030-01-01`, which doesn't exist, gave a `BCP081` warning that the type has no definition and exit code 0.

## Seeing the final notifications

Here's the catch with a loop. The compiled ARM JSON doesn't list the notifications, it contains the expression `union(variables('actualNotifications'), variables('forecastNotification'))`. You can't read the result from the compiler's output.

`bicep snapshot` can. It takes the `.bicepparam` file, evaluates the template and writes out the resources it predicts. I gave it a subscription ID of all zeros and I wasn't logged in to anything:

```bash
bicep snapshot main.bicepparam --subscription-id 00000000-0000-0000-0000-000000000000 --location westeurope
```

Reading the JSON it wrote:

```text
resource: Microsoft.Consumption/budgets 2023-11-01
startDate: 2027-01-01  amount: 200  timeGrain: Monthly
notifications: 4
  actual50: Actual GreaterThanOrEqualTo 50%
  actual80: Actual GreaterThanOrEqualTo 80%
  actual100: Actual GreaterThanOrEqualTo 100%
  forecast: Forecasted GreaterThanOrEqualTo 100%
diagnostics: 0
```

Four, three actual and one forecast, which is under the limit of five.

## A typo the compiler does catch

I wrote the notification as a literal and misspelled `threshold` as `thresholdd`:

```text
Warning BCP035: The specified "object" declaration is missing the following required properties: "threshold". [...]
Warning BCP089: The property "thresholdd" is not allowed on objects of type "Notification". Did you mean "threshold"? [...]
```

Both `bicep build` and `bicep lint` printed those and **exited 0**. A pipeline that only looks at the exit code would pass this file. The fix is the one from the [optional parameters post](/posts/bicep-optional-parameters-null-safe-conditional-resources/): grep the diagnostics for the codes you consider fatal. `bicep build main.bicep --stdout 2>&1 >/dev/null | grep -E "BCP(035|089)"` found both here.

## What the compiler let through

This is the list I'd actually keep. Every item below compiled with exit code 0 and `bicep lint` said nothing:

- **Bad enum values.** `timeGrain: 'Weekly'` and `operator: 'Greater'`. Microsoft Learn lists the allowed values, but there was no diagnostic, on `2023-11-01` or on `2026-06-01`.
- **A start date that isn't the first of the month.** I used `2027-01-15`.
- **A threshold of 5000**, against a documented range that tops out at 1000.
- **Too many notifications.** Six literal ones in one file raised nothing. Through the loop, six actual thresholds plus the forecast made seven, and `bicep snapshot` reported 7 with zero diagnostics.
- **A misspelled property inside the variable that feeds `toObject`.** I changed `thresholdType` to `thresholdTyp` there and the build was silent. In my test the property-name check only fired on a literal written inside the resource, not on the object built in the variable.

So the compiler checks property names on literals and not much else. If you want these caught before a deploy, they have to be checks of your own. The one that's easy to write is the count, because the snapshot gives you the final object:

```python
import json
d = json.load(open("main.snapshot.json"))
n = d["predictedResources"][0]["properties"]["notifications"]
assert len(n) <= 5, f"{len(n)} notifications, limit is 5"
```

I ran that check against both snapshots. It passed the four-notification one and failed the seven-notification one (`recorded/42-count-check.txt`). A regex on `startDate` (`^\d{4}-\d{2}-01$`) in the same step covers the date rule. Neither is a substitute for deploying, because I can't tell you how Azure reports these errors.

## Resource group scope

Removing the `targetScope` line made the same file compile as a resource group template: the schema in the output changed from `subscriptionDeploymentTemplate.json` to `deploymentTemplate.json`. I didn't test a deployment at either scope.

## What I didn't test

I never deployed this, so I can't say whether Azure takes `GreaterThanOrEqualTo` with a percentage like 50, whether the first-of-the-month rule is enforced the way the docs say, or whether the forecast alert fires for a brand-new subscription. I also can't say whether the emails arrive, how long they take, or what an action group does when the budget calls it. And again: nothing here limits what you spend.

## Reproduce it

One script, no Azure login. It needs the Bicep CLI and Python 3.

```bash
./run.sh
cat recorded/05-snapshot-summary.txt
```
