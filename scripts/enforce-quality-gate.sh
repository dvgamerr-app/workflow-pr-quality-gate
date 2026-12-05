#!/usr/bin/env bash

set -euo pipefail

# "warning" (for example: no tests found) is shown in the report but does not block the merge.
failed=$(jq -r '[.[] | select(.outcome != "success" and .outcome != "warning") | .name] | join(", ")' <<<"${CHECKS_JSON:?CHECKS_JSON is required}")
warned=$(jq -r '[.[] | select(.outcome == "warning") | .name] | join(", ")' <<<"$CHECKS_JSON")

if [[ -z "$failed" ]]; then
  if [[ -n "$warned" ]]; then
    printf 'All required checks passed. Warnings (not blocking): %s.\n' "$warned" >>"${GITHUB_STEP_SUMMARY:?GITHUB_STEP_SUMMARY is required}"
  else
    printf '%s\n' "All required checks passed." >>"${GITHUB_STEP_SUMMARY:?GITHUB_STEP_SUMMARY is required}"
  fi
  exit 0
fi

printf 'One or more required checks failed: %s. Merge is blocked by this required check.\n' "$failed" \
  >>"${GITHUB_STEP_SUMMARY:?GITHUB_STEP_SUMMARY is required}"
exit 1
