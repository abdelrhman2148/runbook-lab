---
title: "Azure budget alerts in Bicep: what the compiler checks and misses"
description: "A monthly Azure budget with email alerts in Bicep, compiled offline. Five bad values that build with exit 0, and the parameter decorators that make them fail."
pubDate: 2026-12-08
tags: [azure, bicep, cost]
draft: false
hero:
  src: /media/azure-budget-bicep/cover.png
  alt: "Terminal card: bicep build exits 0 on a budget with timeGrain 'Weekly', and build-params exits 1 with error BCP033 once the value goes through an allowed-values parameter"
  width: 1200
  height: 630
products: [bicep-landing-zone-starter, secure-defaults-free, devops-template-kits-bundle]
affiliates: []
tested:
  date: 2026-12-08
  environment: "Linux x86_64 sandbox, Bicep CLI only, no Azure subscription or login"
  versions: ["Bicep CLI 0.49.2", "Microsoft.Consumption/budgets 2023-11-01 and 2026-06-01 (types only)"]
  evidence: bicep-budget
  notTested: "Deploying any of this to Azure. I did not test that Azure accepts or rejects the budget, that an email arrives, or how long an alert takes. A budget does not stop spending: it only notifies, and what an action group does when called was not tested either. The limits and timings quoted from Microsoft Learn are quoted, not measured."
---

A budget in Azure is an alarm, not a brake. And the Bicep compiler is a weak guard for it: I wrote a budget with `timeGrain: 'Weekly'`, `operator: 'Greater'`, a threshold of 5000 and seven notifications, and `bicep build` and `bicep lint` both exited 0 without a single message.

The fix that worked on this box was to move those values into parameters with `@allowed`, `@maxValue` and `@maxLength`. The same bad values then failed `bicep build-params` with errors and exit code 1. Everything here is compile time on Bicep CLI 0.49.2, with no Azure subscription.

## What Microsoft Learn says (checked 8 December 2026)

I'm quoting these, not measuring them:

- When a threshold is crossed, "resources aren't affected, and your consumption isn't stopped" (the budgets tutorial). You get an email and, if you wire one up, a call to an action group.
- The reference page for `Microsoft.Consumption/budgets` lists 2026-06-01 as the latest API version. The Bicep quickstart still uses 2023-11-01.
- A budget "can have up to five notifications". `timeGrain` takes `Monthly`, `Quarterly`, `Annually` and three billing-period values. `operator` takes `EqualTo`, `GreaterThan` or `GreaterThanOrEqualTo`. The threshold is a percentage between 0 and 1000.
- The start date must be the first of a month. For future dates the reference page says no more than twelve months ahead and the quickstart says three. The two pages disagree, so keep it near the present.
- Cost data is "typically available within 8-24 hours", budgets are evaluated every 24 hours, and the tutorial says emails normally go out within an hour of an evaluation. The budget automation page says recipients get them "within 24 hours of crossing the budget threshold."

Those last two timing claims don't agree either, so I wouldn't promise anyone a particular delay.

## The template

A loop for the actual-cost thresholds and one forecast alert. The full file is `ok/main.bicep` in the evidence folder; this is the core of it:

```bicep
param actualThresholds array = [
  50
  80
  100
]

var actualNotifications = toObject(actualThresholds, t => 'actual${t}', t => {
  enabled: true
  operator: 'GreaterThanOrEqualTo'
  threshold: t
  thresholdType: 'Actual'
  contactEmails: contactEmails
  contactGroups: actionGroupIds
})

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
```

With a `.bicepparam` file setting `amount = 200`, `startDate = '2027-01-01'` and one email address, all three commands were quiet:

```text
$ bicep build main.bicep
[exit 0]
$ bicep lint main.bicep
[exit 0]
$ bicep build-params main.bicepparam --stdout > /dev/null
[exit 0]
```

The same file built clean on API version `2026-06-01`. On `2030-01-01`, which doesn't exist, I got a `BCP081` warning that Bicep "is unable to validate resource properties" and still exit code 0. Deleting the `targetScope` line turned it into a resource group template: the schema in the output changed from `subscriptionDeploymentTemplate.json` to `deploymentTemplate.json`.

## Seeing the notifications with bicep snapshot

The compiled ARM JSON doesn't list the notifications. It holds the expression `union(variables('actualNotifications'), variables('forecastNotification'))`, so you can't count them from the build output.

`bicep snapshot` can. It evaluates the template with the `.bicepparam` values and writes out the resources it predicts. I gave it an all-zeros subscription ID and I wasn't logged in to anything:

```text
$ bicep snapshot main.bicepparam --subscription-id 00000000-0000-0000-0000-000000000000 --location westeurope
[exit 0]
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

Four. Under the limit.

## Warning BCP089, and still exit code 0

I wrote one notification as a literal and misspelled `threshold` as `thresholdd`. This one the compiler noticed:

```text
$ bicep build literal-typos.bicep
literal-typos.bicep(15,7) : Warning BCP035: The specified "object" declaration is missing the following required properties: "threshold". If this is a resource type definition inaccuracy, report it using https://aka.ms/bicep-type-issues. [https://aka.ms/bicep/core-diagnostics#BCP035]
literal-typos.bicep(18,9) : Warning BCP089: The property "thresholdd" is not allowed on objects of type "Notification". Did you mean "threshold"? [https://aka.ms/bicep/core-diagnostics#BCP089]
[exit 0]
```

Both are warnings, so the exit code is 0 and a pipeline that only checks the exit code passes the file. The [Bicep optional parameters guide](/posts/bicep-optional-parameters-null-safe-conditional-resources/) hit the same wall with BCP318, and kubeconform has its own version of it, tested in the [kubeconform strict mode guide](/posts/kubeconform-could-not-find-schema-strict-crds-ci/). My gate here was a grep: `bicep build main.bicep --stdout 2>&1 >/dev/null | grep -E "BCP(035|089)"` found both codes.

## What the compiler let through

Every item below compiled with exit code 0, and `bicep lint` printed nothing:

- `timeGrain: 'Weekly'` and `operator: 'Greater'`, written inline. No diagnostic on `2023-11-01` or on `2026-06-01`.
- A start date of `2027-01-15`.
- A threshold of 5000.
- Six literal notifications in one file. Through the loop, six actual thresholds plus the forecast made seven, and `bicep snapshot` counted 7 with zero diagnostics.
- `thresholdTyp` instead of `thresholdType` inside the variable that feeds `toObject`. The property-name check from the last section fired on a literal in the resource, not on an object built in a variable.

```text
$ bicep build bad-enums.bicep
[exit 0]
$ bicep lint bad-enums.bicep
[exit 0]
$ bicep build rules-not-checked.bicep
[exit 0]
```

## Make the bad values fail: constrained parameters

Bicep 0.49.2 didn't compare `timeGrain` or `operator` against the documented values, on either API version. A parameter can carry the list itself. I moved the three values into decorated parameters, copying the allowed values from the reference page:

```bicep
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
```

Then I fed it the same bad values from a `.bicepparam` file (`'Weekly'`, `'Greater'`, `5000`):

```text
$ bicep build-params fixed-bad.bicepparam --stdout > /dev/null
fixed-bad.bicepparam(3,19) : Error BCP033: Expected a value of type "'Annually' | 'Monthly' | 'Quarterly'" but the provided value is of type "'Weekly'". [https://aka.ms/bicep/core-diagnostics#BCP033]
fixed-bad.bicepparam(4,18) : Error BCP033: Expected a value of type "'EqualTo' | 'GreaterThan' | 'GreaterThanOrEqualTo'" but the provided value is of type "'Greater'". [https://aka.ms/bicep/core-diagnostics#BCP033]
fixed-bad.bicepparam(5,19) : Error BCP327: The provided value (which will always be greater than or equal to 5000) is too large to assign to a target for which the maximum allowable value is 1000. [https://aka.ms/bicep/core-diagnostics#BCP327]
[exit 1]
```

Errors this time, not warnings. With the default values, `build-params` exited 0.

<figure>
  <video controls muted loop playsinline preload="metadata" width="1512" height="726" poster="/media/azure-budget-bicep/demo-poster.png">
    <source src="/media/azure-budget-bicep/demo.mp4" type="video/mp4" />
  </video>
  <figcaption>The inline values build with exit 0; the same values through constrained parameters fail with exit 1. The commands ran for real on the test machine; the typing is animated.</figcaption>
</figure>

The count works the same way. I added `@maxLength(4)` to the `actualThresholds` array in the looped template, because four actual alerts plus the forecast is the documented five. The six-threshold parameter file then failed:

```text
work/seven.bicepparam(6,26) : Error BCP332: The provided value (whose length will always be greater than or equal to 6) is too long to assign to a target for which the maximum allowable length is 4. [https://aka.ms/bicep/core-diagnostics#BCP332]
exit code: 1
```

The three-threshold file still passed. Two caveats from the test. This only checks values that arrive through a parameter, so a value hard-coded in the resource body is back to exit 0, as in the section above. And I found no decorator for "first of the month", so `startDate` needs a check of your own. I used a regex, `\d{4}-\d{2}-01`, on the value in the parameter file:

```text
main.bicepparam 2027-01-01 OK
mid-month.bicepparam 2027-01-15 FAIL: not the first of a month
exit code: 1
```

Helm charts get the same kind of gate from `values.schema.json`: a value with the wrong type or below a minimum fails `helm lint` and `helm template` with exit 1. It has the same blind spot, too. The schema sees values, not what the templates do with them. The [Helm values.schema.json guide](/posts/helm-values-schema-json-validation-errors/) has the cases I ran.

![Flowchart: bad budget values written inline in the resource pass bicep build and lint with exit 0. The same values passed through parameters with allowed, maxValue and maxLength decorators fail bicep build-params with errors BCP033, BCP327 and BCP332 and exit 1. The start date day, Azure accepting the budget and email delivery are not checked offline.](/media/azure-budget-bicep/budget-checks.svg)

For a snapshot-based check instead, this Python counted notifications in the JSON that `bicep snapshot` wrote. It passed the four-notification file and failed the seven (`recorded/42-count-check.txt` in the evidence):

```python
import json
d = json.load(open("main.snapshot.json"))
n = d["predictedResources"][0]["properties"]["notifications"]
assert len(n) <= 5, f"{len(n)} notifications, limit is 5"
```

## What I didn't test

I never deployed this, so I can't say how Azure reports a start date on the 15th or a sixth notification, whether the forecast alert fires on a new subscription, whether the emails arrive or how long they take. I also didn't test what an action group does when the budget calls it. The script that produced every output above is `run.sh` in the evidence folder; it needs the Bicep CLI and Python 3, and no Azure login. Nothing here limits what you spend.
