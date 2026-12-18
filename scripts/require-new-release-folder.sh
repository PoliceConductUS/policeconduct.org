#!/usr/bin/env bash
# A production release always goes into a new folder. Stops when the commit
# already has its site folder or its build folder.
#
# Usage: require-new-release-folder.sh <commit> <site bucket> <release data bucket>
set -euo pipefail
commit="${1:?commit}"
site_bucket="${2:?site bucket}"
data_bucket="${3:?release data bucket}"

for location in "${site_bucket} ${commit}/" "${data_bucket} builds/${commit}/"; do
  read -r bucket prefix <<<"${location}"
  count="$(aws s3api list-objects-v2 --bucket "${bucket}" --prefix "${prefix}" \
    --max-keys 1 --query KeyCount --output text)"
  if [[ "${count}" != 0 ]]; then
    echo "s3://${bucket}/${prefix} already exists. A production release always goes into a new folder: deploy a new commit." >&2
    exit 1
  fi
done
