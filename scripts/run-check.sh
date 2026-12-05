#!/usr/bin/env bash

set -euo pipefail

check_name="${CHECK_NAME:?CHECK_NAME is required}"
check_command="${CHECK_COMMAND:?CHECK_COMMAND is required}"
output_file="${OUTPUT_FILE:?OUTPUT_FILE is required}"
write_summary="${WRITE_SUMMARY:-false}"
summary_pattern="${SUMMARY_PATTERN:-}"

set +e
eval "$check_command" 2>&1 | tee "$output_file"
status=${PIPESTATUS[0]}
set -e

if [[ "$write_summary" == "true" ]]; then
  strip_color() {
    sed -E 's/\x1b\[[0-9;]*m//g'
  }

  {
    printf '## %s\n\n' "$check_name"
    printf '%s\n' '```text'
    if [[ -n "$summary_pattern" ]] && grep -qE "$summary_pattern" "$output_file"; then
      strip_color <"$output_file" | awk -v pat="$summary_pattern" '$0 ~ pat { capture = 1 } capture { print }'
    else
      strip_color <"$output_file"
    fi
    printf '%s\n' '```'
  } >>"${GITHUB_STEP_SUMMARY:?GITHUB_STEP_SUMMARY is required when WRITE_SUMMARY=true}"
fi

exit "$status"
