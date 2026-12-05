#!/usr/bin/env bash

set -euo pipefail

prepare_output() {
  local file="$1"
  local limit="${OUTPUT_LIMIT:-8000}"
  local content

  if [[ -f "$file" ]]; then
    content=$(sed -E 's/\x1b\[[0-9;]*m//g' "$file")
  else
    content="No output was produced."
  fi

  if (( ${#content} > limit )); then
    content="${content:0:limit}"$'\n'"... output truncated; open the workflow run for the full log."
  fi

  printf '%s' "$content"
}

case "${CHECKS_MODE:?CHECKS_MODE is required}" in
  linter)
    lint_output=$(prepare_output "${LINT_OUTPUT_FILE:-lint-check.txt}")
    format_output=$(prepare_output "${FORMAT_OUTPUT_FILE:-format-check.txt}")
    json=$(jq -n \
      --arg lint_outcome "${LINT_OUTCOME:-skipped}" \
      --arg lint_output "$lint_output" \
      --arg format_outcome "${FORMAT_OUTCOME:-skipped}" \
      --arg format_output "$format_output" \
      '[
        {name: "Lint", outcome: $lint_outcome, output: $lint_output, fix: "Fix the reported lint errors."},
        {name: "Format", outcome: $format_outcome, output: $format_output, fix: "Run the configured format command and commit the result."}
      ]')
    ;;
  quality)
    qlty_output=$(prepare_output "${QLTY_OUTPUT_FILE:-qlty-check.txt}")
    smells_output=$(prepare_output "${SMELLS_OUTPUT_FILE:-qlty-smells.txt}")
    metrics_output=$(prepare_output "${METRICS_OUTPUT_FILE:-qlty-metrics.txt}")
    json=$(jq -n \
      --arg qlty_outcome "${QLTY_OUTCOME:-skipped}" \
      --arg qlty_output "$qlty_output" \
      --arg smells_outcome "${SMELLS_OUTCOME:-skipped}" \
      --arg smells_output "$smells_output" \
      --arg metrics_outcome "${METRICS_OUTCOME:-skipped}" \
      --arg metrics_output "$metrics_output" \
      '[
        {name: "Qlty check", outcome: $qlty_outcome, output: $qlty_output, fix: "Run `qlty check`, then resolve every reported finding (lint plus any security/SAST plugins enabled in .qlty/qlty.toml)."},
        {name: "Qlty smells", outcome: $smells_outcome, output: $smells_output, fix: "Run `qlty smells`, then address the reported duplication and complexity issues."},
        {name: "Qlty metrics", outcome: $metrics_outcome, output: $metrics_output, fix: "Run `qlty metrics` to review the report."}
      ]')
    ;;
  tester)
    test_output=$(prepare_output "${TEST_OUTPUT_FILE:-test-check.txt}")
    coverage_output=$(prepare_output "${COVERAGE_OUTPUT_FILE:-coverage-summary.txt}")
    test_outcome="${TEST_OUTCOME:-skipped}"
    coverage_outcome="${COVERAGE_OUTCOME:-skipped}"
    test_warn=""
    coverage_warn=""

    # A command that exits 0 but says there is nothing to run is not a real pass.
    # Report it as "warning" (not blocking) instead of a green check.
    no_tests_pattern="${NO_TESTS_PATTERN:-no tests? (found|specified|in this|to run|yet|available)|no tests ran|ran 0 tests|0 tests? (run|ran|found)|collected 0 items}"
    no_coverage_pattern="${NO_COVERAGE_PATTERN:-no coverage( report| data)?|coverage (report|data) (not found|is empty|unavailable)|no data to report}"
    if [[ "$test_outcome" == "success" ]] && grep -qiE "$no_tests_pattern" <<<"$test_output"; then
      test_outcome="warning"
      test_warn="No tests were found. Add tests so changes can be verified."
    fi
    if [[ "$coverage_outcome" == "success" ]] && grep -qiE "$no_coverage_pattern" <<<"$coverage_output"; then
      coverage_outcome="warning"
      coverage_warn="No coverage report was produced. Add tests and a coverage script (for example test:cov)."
    fi

    json=$(jq -n \
      --arg test_outcome "$test_outcome" \
      --arg test_output "$test_output" \
      --arg test_warn "$test_warn" \
      --arg coverage_outcome "$coverage_outcome" \
      --arg coverage_output "$coverage_output" \
      --arg coverage_warn "$coverage_warn" \
      '[
        {name: "Tests", outcome: $test_outcome, output: $test_output, fix: "Fix the failing tests.", warn: $test_warn},
        {name: "Coverage", outcome: $coverage_outcome, output: $coverage_output, fix: "Restore the required coverage threshold.", warn: $coverage_warn}
      ]')
    ;;
  *)
    printf 'Unsupported checks mode: %s\n' "$CHECKS_MODE" >&2
    exit 1
    ;;
esac

delimiter="CHECKS_JSON_EOF_$$"
{
  printf 'json<<%s\n' "$delimiter"
  printf '%s\n' "$json"
  printf '%s\n' "$delimiter"
} >>"${GITHUB_OUTPUT:?GITHUB_OUTPUT is required}"
