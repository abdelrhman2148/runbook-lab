#!/usr/bin/env bash
# .git/hooks/pre-commit : lint staged workflow files only
files=$(git diff --cached --name-only --diff-filter=ACM -- '.github/workflows/*.yml' '.github/workflows/*.yaml')
[ -z "$files" ] && exit 0
# shellcheck disable=SC2086
actionlint -no-color $files
