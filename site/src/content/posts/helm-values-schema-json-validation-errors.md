---
title: "helm values.schema.json: what lint, template and install catch"
description: "values.schema.json fails the same way in helm lint, template and install, but skips disabled subcharts and lets typos through. Tested with Helm 4.3.3 and kubeconform."
pubDate: 2026-12-09
tags: [helm, kubernetes, kubeconform, validation]
draft: false
hero:
  src: /media/helm-values-schema/cover.png
  alt: "Terminal card: helm template exits 1 on replicaCount=0 with a schema error, and exits 0 when the key is misspelled replicaCout"
  width: 1200
  height: 630
products: []
ctaNone: "No Helm or Kubernetes product in the kit list; the commands here are standalone."
affiliates: []
tested:
  date: 2026-12-09
  environment: "Linux x86_64 sandbox, no cluster, no kubectl; charts are local folders; kubeconform fetched its schemas over HTTPS"
  versions: ["Helm v4.3.3", "kubeconform v0.8.0"]
  evidence: helm-values-schema
  notTested: "A real cluster: a plain helm install past the reachability check, helm upgrade, and --dry-run=server. Helm 3, which may differ. Charts pulled from a repository or an OCI registry (the subchart here is a local folder), library charts, remote $ref in a schema, and JSON Schema drafts other than draft-07. Other kubeconform versions."
---

`helm lint`, `helm template` and `helm install` all run `values.schema.json` against your final values and stop with `values don't meet the specifications of the schema(s)`. Fix the value the message points at, or fix the schema. Two things about that check cost me time: a subchart that is switched off isn't validated, and a schema without `additionalProperties: false` accepts a misspelled key without a word.

I built one small chart with a subchart and ran every case below with Helm v4.3.3, no cluster. At the end I piped the rendered output into kubeconform, because the schema only ever sees values.

## The chart and the schema

The chart is called `webapp`. It renders a Deployment, and it has a local subchart called `cache` that renders a ConfigMap. The parent schema requires `replicaCount` (an integer, at least 1) and an `image` object with string `repository` and `tag`. The subchart schema limits `maxMemoryMb` to 16 through 1024. The files are in the evidence folder.

I used Helm v4.3.3. It came out on 2026-12-06 as a security release and was still the latest when I checked on 2026-12-09; the [release notes](https://github.com/helm/helm/releases/tag/v4.3.3) list the checksums. I downloaded it from get.helm.sh and checked the sha256 first.

```text
v4.3.3+gcd79a89
v0.8.0
Linux x86_64
```

The first line is `helm version --short`, the second is `kubeconform -v`. With default values, lint passes:

```text
$ helm lint webapp
==> Linting webapp
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
[exit 0]
```

The `[exit N]` lines are added by my test script. Helm doesn't print them.

## The same failure in lint, template and install

The [Helm chart docs](https://helm.sh/docs/topics/charts/) say the schema is applied by `helm install`, `helm upgrade`, `helm lint` and `helm template`, to the final `.Values` object and not just to `values.yaml`. I tested three of the four. I did not test `helm upgrade`.

A wrong type, caught by lint:

```text
$ helm lint webapp --set replicaCount=zero
==> Linting webapp
[INFO] Chart.yaml: icon is recommended
[ERROR] values.yaml: - at '/replicaCount': got string, want integer

[ERROR] templates/: values don't meet the specifications of the schema(s) in the following chart(s):
webapp:
- at '/replicaCount': got string, want integer


Error: 1 chart(s) linted, 1 chart(s) failed
[exit 1]
```

That's one mistake reported twice. The first `[ERROR]` line is lint's own pass over the values, the second is the render step. Count it once. The pointer reads `/replicaCount`, a JSON pointer into the values, and the schema's file name never appears.

`helm template` drops the lint framing and prints just the error. A value below the minimum:

```text
$ helm template r webapp --set replicaCount=0
Error: values don't meet the specifications of the schema(s) in the following chart(s):
webapp:
- at '/replicaCount': minimum: got 0, want 1

[exit 1]
```

It reports every violation in one run, which I didn't expect. I broke three values at once. Helm printed them in a different order on different runs, so I sorted the lines by path in the recorded file:

```text
$ helm template r webapp --set service.port=99999 --set replicaCount=0 --set image.tag=1234
Error: values don't meet the specifications of the schema(s) in the following chart(s):
webapp:
- at '/image/tag': got number, want string
- at '/replicaCount': minimum: got 0, want 1
- at '/service/port': maximum: got 99,999, want 65,535

[exit 1]
```

The numbers get thousands separators in the message (`99,999`). If you grep CI logs for a value, search for the key path instead.

<figure>
  <video controls muted loop playsinline preload="metadata" width="1356" height="726" poster="/media/helm-values-schema/demo-poster.png">
    <source src="/media/helm-values-schema/demo.mp4" type="video/mp4" />
  </video>
  <figcaption>A schema error, then a misspelled key that passes, then the same typo failing under <code>additionalProperties: false</code>. The commands run for real on the test machine; the typing is animated.</figcaption>
</figure>

## helm install with no cluster

Plain `helm install` needs a cluster. With no reachable one, it stopped on that, and the bad value never came up:

```text
$ helm install r webapp --set replicaCount=0
level=ERROR msg="cluster reachability check failed: kubernetes cluster unreachable: Get \"http://localhost:8080/version\": dial tcp [::1]:8080: connect: connection refused"
Error: INSTALLATION FAILED: cluster reachability check failed: kubernetes cluster unreachable: Get "http://localhost:8080/version": dial tcp [::1]:8080: connect: connection refused
[exit 1]
```

That `localhost:8080` is the fallback when no kubeconfig exists. For a check that runs without credentials, `--dry-run=client` works. The help text says it "avoids cluster connections", and it did validate the schema:

```text
$ helm install r webapp --dry-run=client --set replicaCount=0
Error: INSTALLATION FAILED: values don't meet the specifications of the schema(s) in the following chart(s):
webapp:
- at '/replicaCount': minimum: got 0, want 1

[exit 1]
```

Same message as `template`, with `INSTALLATION FAILED:` in front. The escape hatch is `--skip-schema-validation`, which the docs mention for air-gapped charts with remote references. With it, the same bad value renders without complaint. I trimmed the output to the replicas line:

```text
  replicas: 0
```

## --set guesses types, and 1234 is not a string

My `image.tag` is a string in the schema. `--set image.tag=1.30` worked and rendered `nginx:1.30`:

```text
$ helm template r webapp --set image.tag=1.30 | grep image:
          image: "nginx:1.30"
[exit 0]
```

Then I tried a tag made of digits only:

```text
$ helm template r webapp --set image.tag=1234
Error: values don't meet the specifications of the schema(s) in the following chart(s):
webapp:
- at '/image/tag': got number, want string

[exit 1]
```

`--set` turned `1234` into a number, but `1.30` stayed a string. `--set-string` is the fix:

```text
$ helm template r webapp --set-string image.tag=1234 | grep image:
          image: "nginx:1234"
[exit 0]
```

A values file behaves differently from `--set`. I put `tag: 1.30` in a YAML file, unquoted, and the schema rejected it:

```text
$ helm template r webapp -f ../tag-float.yaml
Error: values don't meet the specifications of the schema(s) in the following chart(s):
webapp:
- at '/image/tag': got number, want string

[exit 1]
```

So the same `1.30` passes on the command line and fails in a file. The schema is doing you a favour here. With `--skip-schema-validation`, that file rendered `image: "nginx:1.3"`, trailing zero gone. Quote tags in values files.

## A subchart that is switched off is not checked

The docs say the final values are checked against all subchart schemas. They don't say what happens to a disabled subchart. My `cache` subchart is gated by `condition: cache.enabled`. With it enabled, a bad value fails and names the subchart:

```text
$ helm template r webapp --set cache.maxMemoryMb=8
Error: values don't meet the specifications of the schema(s) in the following chart(s):
cache:
- at '/maxMemoryMb': minimum: got 8, want 16

[exit 1]
```

Now the same bad value with `cache.enabled=false`:

```text
$ helm lint webapp --set cache.enabled=false --set cache.maxMemoryMb=8
==> Linting webapp
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
[exit 0]
```

`helm template` with the same flags also exited `0` and rendered only the Deployment. The invalid `8` sits in your values until someone flips the switch, and then the install fails. If a subchart is off by default, a CI run with defaults proves nothing about its values. I'd add a lint run per subchart toggle you care about.

<figure>
  <video controls muted loop playsinline preload="metadata" width="1356" height="610" poster="/media/helm-values-schema/demo-subchart-poster.png">
    <source src="/media/helm-values-schema/demo-subchart.mp4" type="video/mp4" />
  </video>
  <figcaption>The same bad subchart value, with the subchart enabled and disabled. The commands run for real; the typing is animated.</figcaption>
</figure>

## What a missing additionalProperties: false lets through

A JSON Schema accepts keys it doesn't list unless you say otherwise. I misspelled `replicaCount` as `replicaCout`:

```text
$ helm template r webapp --set replicaCout=5 --show-only templates/deployment.yaml
---
# Source: webapp/templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: r-web
spec:
  replicas: 2
  selector:
    matchLabels:
      app: r-web
  template:
    metadata:
      labels:
        app: r-web
    spec:
      containers:
        - name: web
          image: "nginx:1.27"
          ports:
            - containerPort: 80

[exit 0]
```

Exit `0`, and `replicas: 2` from the defaults. The `5` went nowhere. The kubeconform guide on this site covers the same family of bug, where [a misspelled field passes without `-strict`](/posts/kubeconform-could-not-find-schema-strict-crds-ci/). Here I added `"additionalProperties": false` to the root of a copy of the chart (`webapp-strict`):

```text
$ helm template r webapp-strict --set replicaCout=5
Error: values don't meet the specifications of the schema(s) in the following chart(s):
webapp-strict:
- at '': additional properties 'replicaCout' not allowed

[exit 1]
```

The empty `at ''` means the root object. Note that the strict schema has to list `cache` and `global` as properties too. Without them, a default render fails on `cache`, a key that `values.yaml` itself sets. I hit that while building the copy: the same `additional properties` error, naming `cache` this time.

## Strict subcharts need global and enabled

I also made the subchart schema strict. It lists only `maxMemoryMb`, which is all the subchart's own `values.yaml` sets. Default render, no flags:

```text
$ helm template r ../work/strict-nosub
Error: values don't meet the specifications of the schema(s) in the following chart(s):
cache:
- at '': additional properties 'enabled', 'global' not allowed

[exit 1]
```

Helm prints those two names in a different order from run to run. I sorted them in the recorded file. I never set `global` or `enabled` anywhere in the subchart. Helm hands the subchart a `global` map, and the parent's `cache.enabled` flag comes through as the subchart's own `enabled`. A strict subchart schema has to declare both, even if you use neither. In my fix, `webapp-strict` lists `enabled` and `global` under the subchart's properties, and `helm lint webapp-strict` exits `0`. I found this by running it. It isn't in the docs page I read, and I only tested it with a local subchart, so a chart pulled from a repository may behave differently.

## kubeconform sees only the rendered output

The schema validates values. It can't see what the templates do with them. I piped the rendered default chart into kubeconform, the way the [kubeconform guide](/posts/kubeconform-could-not-find-schema-strict-crds-ci/) sets it up:

```text
$ helm template r webapp | kubeconform -strict -summary -
Summary: 2 resources found parsing stdin - Valid: 2, Invalid: 0, Errors: 0, Skipped: 0
[exit 0]
```

kubeconform can't catch the `replicaCout` typo either. The typo never reaches the output, so the manifests are fine:

```text
$ helm template r webapp --set replicaCout=5 | kubeconform -strict -summary -
Summary: 2 resources found parsing stdin - Valid: 2, Invalid: 0, Errors: 0, Skipped: 0
[exit 0]
```

For the opposite case I changed one template line to `replicas: {{ .Values.replicaCount | quote }}`. The values are still valid integers, so lint passes. The rendered Deployment has `replicas: "2"`, and that is what kubeconform rejects:

```text
$ helm template r ../work/quoted | kubeconform -strict -summary -
stdin - Deployment r-web is invalid: problem validating schema. Check JSON formatting: jsonschema validation failed with 'https://raw.githubusercontent.com/yannh/kubernetes-json-schema/master/master-standalone-strict/deployment-apps-v1.json#' - at '/spec/replicas': got string, want null or integer
Summary: 2 resources found parsing stdin - Valid: 1, Invalid: 1, Errors: 0, Skipped: 0
[exit 1]
```

So the schema and kubeconform cover different halves. I'd run `helm lint` for the schema and the `helm template | kubeconform -strict` pipe for the output, and keep both in the same CI job. If that job lives in a GitHub Actions file, [actionlint](/posts/github-actions-actionlint-pre-commit-script-injection/) can check the workflow itself. I didn't run any of this on a real cluster, so `--dry-run=server` and anything the API server rejects at admission are still untested.

![Flow from merged values through values.schema.json and templates to kubeconform, with the cases each step catches: wrong type or range, misspelled keys, disabled subcharts and bad rendered fields.](/media/helm-values-schema/values-to-kubeconform.svg)
