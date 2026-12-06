---
title: "Lint GitHub Actions locally with actionlint (and a pre-commit hook)"
description: "Catch bad runner labels, script injection, missing jobs, undefined step outputs and shell errors before you push. Real actionlint output and a pre-commit hook."
pubDate: 2026-12-02
tags: [github-actions, ci, security]
products: [gha-cicd-pack, secure-defaults-free]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox, git 2.x, no GitHub account or runners"
  versions: ["actionlint 1.7.12", "ShellCheck 0.11.0"]
  evidence: github-actions-actionlint
  notTested: "Running the workflows on GitHub. actionlint is a static checker: it finds mistakes in the file, it does not prove the workflow succeeds. Windows and macOS installs were not tried."
---

A typo in `runs-on` or a `needs:` name only shows up after you push, wait for a runner and open the Actions tab. `actionlint` finds those mistakes on your own machine in a moment, before the commit. To see how much it really catches, I wrote one workflow with mistakes in it on purpose and ran the tool over it, then wired it into a git hook.

## Install

actionlint is a single Go binary. I took the `linux_amd64` tarball from its GitHub releases page. If you also want your `run:` scripts checked, put `shellcheck` on your `PATH`. actionlint calls it automatically when it finds it, and one of the findings below comes from ShellCheck.

## The broken workflow

Five mistakes are hiding in this file:

```yaml
name: CI
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  build:
    runs-on: ubuntu-lates
    steps:
      - uses: actions/checkout@v4
      - name: Greet the PR
        run: echo "Thanks for ${{ github.event.pull_request.title }}"
      - name: Build
        run: |
          files=$(ls src/*.js)
          for f in $files; do
            echo $f
          done
      - name: Use output of a step that does not exist
        run: echo "${{ steps.compile.outputs.result }}"
  deploy:
    needs: biuld
    runs-on: ubuntu-latest
    steps:
      - run: echo deploy
```

Run it by passing the file:

```bash
actionlint .github/workflows/ci.yml
```

This is the actual output. I shortened the long list of valid labels:

```text
.github/workflows/ci.yml:8:14: label "ubuntu-lates" is unknown. available labels are "windows-latest", ... [runner-label]
.github/workflows/ci.yml:12:35: "github.event.pull_request.title" is potentially untrusted. avoid using it directly in inline scripts. instead, pass it through an environment variable. ... [expression]
.github/workflows/ci.yml:14:9: shellcheck reported issue in this script: SC2086:info:3:8: Double quote to prevent globbing and word splitting [shellcheck]
.github/workflows/ci.yml:20:24: property "compile" is not defined in object type {} [expression]
.github/workflows/ci.yml:21:3: job "deploy" needs job "biuld" which does not exist in this workflow [job-needs]
```

The exit code was `1`. Each line is `file:line:column`, a message, and the rule name in brackets.

## Fixing each one

The typo and the `needs` name are plain edits: `ubuntu-latest` and `needs: build`.

The script injection warning is the one worth slowing down for. `${{ github.event.pull_request.title }}` gets pasted into the shell script before the shell ever runs, so a pull request title with quotes and a command in it becomes part of your script. Pass it through an environment variable and the shell treats it as data:

```yaml
- name: Greet the PR
  env:
    PR_TITLE: ${{ github.event.pull_request.title }}
  run: echo "Thanks for ${PR_TITLE}"
```

The ShellCheck finding is the unquoted `$f`. A glob loop doesn't need the `$(ls ...)` detour anyway:

```yaml
- name: Build
  run: |
    for f in src/*.js; do
      echo "$f"
    done
```

The undefined step reference (`steps.compile.outputs.result`) points at a step that doesn't exist, so the expression would be empty at run time. Either give the step that produces the value `id: compile`, or drop the reference. In my fixed workflow I removed that step, which is why it's gone from the corrected file in the evidence folder. That file also has a `permissions: contents: read` block I added while I was in there. actionlint didn't ask for it.

After those edits, actionlint printed nothing and exited `0`.

## Self-hosted runner labels

If you use a custom label, actionlint calls it unknown:

```yaml
runs-on: [self-hosted, gpu-box]
```

```text
.github/workflows/ci.yml:5:28: label "gpu-box" is unknown. available labels are ...
```

You declare it in `.github/actionlint.yaml`:

```yaml
self-hosted-runner:
  labels:
    - gpu-box
```

Here's a gotcha that's easy to miss: in my test the config file was only picked up inside a git repository. In a plain folder the same command still complained about `gpu-box`, even with the config sitting in the right place. After `git init` it exited `0`. If your config seems to be ignored, check that first.

## A pre-commit hook that blocks bad workflows

Save this as `.git/hooks/pre-commit` and make it executable with `chmod +x`:

```bash
#!/usr/bin/env bash
files=$(git diff --cached --name-only --diff-filter=ACM -- '.github/workflows/*.yml' '.github/workflows/*.yaml')
[ -z "$files" ] && exit 0
# shellcheck disable=SC2086
actionlint -no-color $files
```

I tried both paths. Committing the broken workflow printed the five findings above, and `git commit` exited `1` with nothing committed. Committing the fixed one went through (`1 file changed, 27 insertions(+)`).

Hooks in `.git/hooks` aren't shared through the repository, so a teammate who clones it gets nothing. For a team, run the same command in CI as well, or use a hook manager so everyone gets the hook.

## What this doesn't replace

actionlint reads the file. It can't know whether a secret exists, whether an action version is the one you want, or whether your deploy actually works. I treat it as a fast first filter and nothing more. Secrets passed to a reusable workflow are a partial exception: actionlint checks them when the called workflow is a local file that declares its secrets, and stays quiet otherwise. The [reusable workflow secrets guide](/posts/github-actions-reusable-workflow-secrets-inherit-errors/) has the eleven cases I tested. If the same pipeline ships Kubernetes manifests, [kubeconform](/posts/kubeconform-could-not-find-schema-strict-crds-ci/) is the equivalent check for those, with two flags that can let broken YAML exit 0.

## Reproduce it

The workflows, the hook and the script are in the evidence folder. `./run.sh` regenerates every output shown here.
