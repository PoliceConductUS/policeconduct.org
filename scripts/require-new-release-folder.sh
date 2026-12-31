#!/usr/bin/env bash
# A production release always goes into a new folder. Stops when the commit
# already has its folder in the site bucket.
#
# Usage: require-new-release-folder.sh <commit> <site bucket>
set -euo pipefail
commit="${1:?commit}"
site_bucket="${2:?site bucket}"

count="$(aws s3api list-objects-v2 --bucket "${site_bucket}" --prefix "${commit}/" \
  --max-keys 1 --query KeyCount --output text)"
if [[ "${count}" != 0 ]]; then
  echo "s3://${site_bucket}/${commit}/ already exists. A production release always goes into a new folder: deploy a new commit." >&2
  exit 1
fi
