---
title: "Bicep optional parameters: ?, .? and ?? with conditional resources"
description: "Make Bicep parameters optional with nullable types, safe dereference (.?) and coalesce (??), add conditional resources, and see why bicep lint can exit 0 with warnings."
pubDate: 2026-12-02
tags: [bicep, azure, iac]
products: [bicep-landing-zone-starter, secure-defaults-free]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox, Bicep CLI only, no Azure subscription"
  versions: ["Bicep CLI 0.49.2"]
  evidence: bicep-optional
  notTested: "A real deployment or what-if against Azure. Everything here is compile and lint output. I checked the generated ARM expressions, not the behavior of Azure Resource Manager."
---

Bicep modules tend to grow a pile of optional settings. Callers should be able to leave them out and the module should pick a sensible default. Three small features cover most of it: nullable types (`?`), safe dereference (`.?`) and coalesce (`??`). Add `if` on a resource and you can skip the old `union()` and `contains()` gymnastics.

The part that surprised me came later: the compiler can tell you a deployment will fail, and `bicep lint` still exits 0. More on that below.

## The module

```bicep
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
  sku: { name: sku }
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
```

Reading it top to bottom: the `?` after the closing brace of `options` makes the whole object optional, and each `string?` inside makes that property optional too. `options.?sku` reads the property and gives you `null` if the object or the property is missing, rather than failing. `?? 'Standard_LRS'` fills in the default when the left side is `null`. And `= if (enableLogsContainer)` creates the container only when the flag is true.

`bicep build main.bicep` exited `0` with no messages.

## What it compiles to

I didn't want to take the mapping on faith, so I read the generated ARM JSON:

```text
"sku":    "[coalesce(tryGet(parameters('options'), 'sku'), 'Standard_LRS')]",
"minTls": "[coalesce(tryGet(parameters('options'), 'minTlsVersion'), 'TLS1_2')]",
"tags":   "[coalesce(tryGet(parameters('options'), 'tags'), createObject())]",
```

The conditional container carries:

```text
condition: [parameters('enableLogsContainer')]
```

The ternary in the output compiled to `if(parameters('enableLogsContainer'), resourceId(...), 'not-created')`. That's why the output doesn't blow up trying to read a container that was never created.

## The mistake: skipping `.?` on an optional object

Here's the same idea written carelessly. I dropped the `.?` and also left a parameter unused:

```bicep
param unusedThing string = 'x'
param options {
  sku: string?
}?

resource sa '...' = {
  ...
  sku: {
    name: options.sku
  }
}
```

`bicep build` exited `0`, and so did `bicep lint`. Both printed the same three warnings:

```text
Warning no-unused-params: Parameter "unusedThing" is declared but never used.
Warning BCP321: Expected a value of type "string" but the provided value is of type "null | string".
Warning BCP318: The value of type "null | { sku: null | string }" may be null at the start of the deployment, which would cause this access expression (and the overall deployment with it) to fail.
```

BCP318 deserves more attention than its yellow label suggests. It's the compiler saying that a caller who leaves out `options` can end up with a failed deployment. Nobody reading a green pipeline would know.

## Gotcha: warnings don't fail your pipeline

If CI only checks the exit code, that broken file passes. Kubernetes manifests have a similar trap: [kubeconform exits 0 on a misspelled field](/posts/kubeconform-could-not-find-schema-strict-crds-ci/) unless you pass `-strict`. Back to Bicep: I tried two ways to tighten it.

The first is to raise a linter rule to `error` in `bicepconfig.json`:

```json
{
  "analyzers": {
    "core": {
      "rules": {
        "no-unused-params": { "level": "error" }
      }
    }
  }
}
```

With that file in place, `bicep lint` printed `Error no-unused-params ...` and exited `1`. The two BCP lines stayed warnings, and that's the catch: this config sets linter rules, and BCP318 comes from the compiler, not the linter. I didn't find a way to promote it with this file, so I didn't claim one.

The second is a grep gate in CI for the codes you decide are fatal:

```bash
bicep build main.bicep --stdout 2>&1 >/dev/null | grep -q "BCP318" && exit 1
```

I ran exactly that pipeline against the broken file and it found BCP318, so CI would have exited 1 there. The redirect order matters: `2>&1 >/dev/null` sends the diagnostics into the pipe and throws the compiled JSON away. Pick the warning codes your team considers fatal and list them explicitly, because a blanket "any warning fails" rule is easy to hit with warnings you can't fix.

Some mistakes don't get a warning at all. In the [Azure budget alerts guide](/posts/azure-budget-alert-bicep-what-compile-checks-and-misses/), `timeGrain: 'Weekly'` built with exit 0 and no message, and only an `@allowed` parameter turned it into an error.

## Reproduce it

Both Bicep files, the config and the script that generated every output on this page are in the evidence folder. Run `./run.sh`.
