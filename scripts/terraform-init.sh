#!/usr/bin/env bash
set -euo pipefail

# Initialize a Terraform stack against the state bucket of the signed-in AWS
# account. No file in this repository holds the account number.
# Usage: terraform-init.sh STACK_DIR [terraform init arguments...]
STACK_DIR="${1:?Usage: terraform-init.sh STACK_DIR [terraform init arguments...]}"
shift
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

for command in aws terraform; do
  if ! command -v "$command" >/dev/null 2>&1; then
    echo "Error: $command is required to initialize a Terraform stack." >&2
    exit 1
  fi
done

# Read only the AWS_PROFILE key from the local .env, without sourcing it, when
# the shell has not set one.
if [[ -z "${AWS_PROFILE:-}" && -f "${REPO_ROOT}/.env" ]]; then
  env_profile="$(sed -n 's/^AWS_PROFILE=//p' "${REPO_ROOT}/.env" | tail -n 1 | tr -d "\"'")"
  if [[ -n "${env_profile}" ]]; then
    export AWS_PROFILE="${env_profile}"
  fi
fi

account="$(aws sts get-caller-identity --query Account --output text)"
if [[ ! "${account}" =~ ^[0-9]{12}$ ]]; then
  echo "Error: AWS caller account is missing or invalid." >&2
  exit 1
fi

terraform -chdir="${STACK_DIR}" init -input=false \
  -backend-config="bucket=policeconduct-tfstate-${account}" "$@"
