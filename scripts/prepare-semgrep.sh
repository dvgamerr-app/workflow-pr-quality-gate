#!/usr/bin/env bash

set -euo pipefail

# qlty runs `semgrep --config .semgrep.yaml`. Provide the shared rules unless the repository has its own,
# and only when the repository actually enables the Semgrep plugin (other repositories must not get an extra file).
rules="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/semgrep/rules.yaml"
workspace="${WORKSPACE_DIR:-${GITHUB_WORKSPACE:-.}}"
target="$workspace/.semgrep.yaml"

if ! grep -qE '^[[:space:]]*name[[:space:]]*=[[:space:]]*"semgrep"' "$workspace/.qlty/qlty.toml" 2>/dev/null; then
  printf '%s\n' "The Semgrep plugin is not enabled in .qlty/qlty.toml; skipping."
  exit 0
fi

if [[ -f "$target" ]]; then
  printf '%s\n' "Using the repository's own .semgrep.yaml."
  exit 0
fi

cp "$rules" "$target"
printf '%s\n' "Installed the shared Semgrep rules as .semgrep.yaml."
