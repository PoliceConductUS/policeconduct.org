#!/usr/bin/env bash
set -euo pipefail

# PostToolUse hook for Write and Edit: run the personal-data scan on the file
# that was just written. The scan also refuses hard-coded AWS account numbers.
# Reads the hook JSON on stdin. Exit 2 sends the findings back to the agent.
file="$(jq -r '.tool_input.file_path // empty')"
if [[ -z "${file}" || ! -f "${file}" ]]; then
  exit 0
fi

# Scan with the scanner of the checkout that holds the file, so an edit in a
# sibling branch folder is checked by that branch's rules.
if ! root="$(git -C "$(dirname "${file}")" rev-parse --show-toplevel 2>/dev/null)"; then
  exit 0
fi
if [[ ! -f "${root}/scripts/scan-personal-data.mjs" ]]; then
  exit 0
fi
# Git-ignored files are never committed, so the scan does not apply to them.
if git -C "${root}" check-ignore -q -- "${file}"; then
  exit 0
fi

if ! output="$(cd "${root}" && node scripts/scan-personal-data.mjs --files "${file}" 2>&1)"; then
  printf '%s\n' "${output}" >&2
  exit 2
fi
