#!/usr/bin/env bash

set -euo pipefail

write_output() {
  local name="$1"
  local value="$2"
  local delimiter="RUNTIME_CONFIG_${name}_EOF_$$"

  {
    printf '%s<<%s\n' "$name" "$delimiter"
    printf '%s\n' "$value"
    printf '%s\n' "$delimiter"
  } >>"$GITHUB_OUTPUT"
}

detect_requirements_file() {
  local candidate

  for candidate in requirements_dev.txt requirements-dev.txt requirements.txt; do
    if [[ -f "$candidate" ]]; then
      printf '%s' "$candidate"
      return
    fi
  done

  return 0
}

mode="${CONFIG_MODE:?CONFIG_MODE is required}"
runtime="${INPUT_RUNTIME:?INPUT_RUNTIME is required}"
package_manager="${INPUT_PACKAGE_MANAGER:-npm}"
python_package_manager="${INPUT_PYTHON_PACKAGE_MANAGER:-auto}"

default_install=""
default_lint=""
default_format=""
default_test=""
default_coverage=""
default_coverage_path=""

case "$runtime" in
  bun)
    command_runner="bun run --bun"
    default_install="bun install --frozen-lockfile --ignore-scripts"
    default_lint="${command_runner} lint"
    default_format="${command_runner} format:check"
    default_test="${command_runner} test"
    default_coverage="${command_runner} test:cov"
    default_coverage_path="coverage/"
    ;;
  node)
    case "$package_manager" in
      yarn)
        command_runner="yarn run"
        default_install="yarn install --frozen-lockfile"
        ;;
      pnpm)
        command_runner="pnpm run"
        default_install="pnpm install --frozen-lockfile"
        ;;
      npm)
        command_runner="npm run"
        default_install="npm ci"
        ;;
      *)
        printf 'Unsupported Node.js package manager: %s\n' "$package_manager" >&2
        exit 1
        ;;
    esac
    default_lint="${command_runner} lint"
    default_format="${command_runner} format:check"
    default_test="${command_runner} test"
    default_coverage="${command_runner} test:cov"
    default_coverage_path="coverage/"
    ;;
  go)
    if [[ "$mode" == "linter" ]]; then
      printf 'Runtime go is not supported by pr-linter; use pr-quality instead.\n' >&2
      exit 1
    fi
    default_install="go mod download"
    default_test="go test ./..."
    default_coverage="go test -coverprofile=coverage.out -covermode=atomic ./... && go tool cover -func=coverage.out"
    default_coverage_path="coverage.out"
    ;;
  python)
    if [[ "$python_package_manager" == "auto" ]]; then
      if [[ -f uv.lock ]]; then
        python_package_manager="uv"
      else
        python_package_manager="pip"
      fi
    fi

    case "$python_package_manager" in
      uv)
        default_install="uv sync --frozen"
        default_lint="uv run ruff check ."
        default_format="uv run ruff format --check ."
        default_test="uv run pytest"
        default_coverage="uv run pytest --cov=. --cov-report=term-missing --cov-report=xml:coverage.xml"
        ;;
      pip)
        requirements_file="$(detect_requirements_file)"
        if [[ -n "$requirements_file" ]]; then
          default_install="python -m pip install -r ${requirements_file}"
        else
          default_install="python -m pip install -e '.[dev]'"
        fi
        default_lint="python -m flake8 ."
        default_format="python -m black --check ."
        default_test="python -m pytest"
        default_coverage="python -m pytest --cov=. --cov-report=term-missing --cov-report=xml:coverage.xml"
        ;;
      *)
        printf 'Unsupported Python package manager: %s\n' "$python_package_manager" >&2
        exit 1
        ;;
    esac
    default_coverage_path="coverage.xml"
    ;;
  *)
    printf 'Unsupported runtime: %s\n' "$runtime" >&2
    exit 1
    ;;
esac

write_output "install" "${INPUT_INSTALL_COMMAND:-$default_install}"
write_output "python_package_manager" "$python_package_manager"

case "$mode" in
  linter)
    write_output "lint" "${INPUT_LINT_COMMAND:-$default_lint}"
    write_output "format" "${INPUT_FORMAT_COMMAND:-$default_format}"
    ;;
  quality)
    if [[ "${INPUT_QLTY_SCAN_SCOPE:-diff}" == "diff" && -n "${PR_BASE_SHA:-}" ]]; then
      qlty_scope="--upstream=${PR_BASE_SHA}"
    else
      qlty_scope="--all"
    fi

    qlty_fail_level=""
    if [[ -n "${INPUT_QLTY_FAIL_LEVEL:-}" ]]; then
      qlty_fail_level="--fail-level=${INPUT_QLTY_FAIL_LEVEL}"
    fi

    write_output "qlty_scope" "$qlty_scope"
    write_output "qlty_fail_level" "$qlty_fail_level"
    ;;
  tester)
    write_output "test" "${INPUT_TEST_COMMAND:-$default_test}"
    write_output "coverage" "${INPUT_COVERAGE_COMMAND:-$default_coverage}"
    write_output "coverage_path" "${INPUT_COVERAGE_PATH:-$default_coverage_path}"
    ;;
  *)
    printf 'Unsupported configuration mode: %s\n' "$mode" >&2
    exit 1
    ;;
esac
