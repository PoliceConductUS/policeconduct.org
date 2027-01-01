#!/usr/bin/env bash
# Called after verification, with the site bucket for this host.
set -euo pipefail
namespace="${1:?deployment target}"
bucket="${2:?site bucket}"
release_id="$(cat .release/id)"
case "${release_id}" in
  ""|.|..|*/*|*\\*) echo "Expected a single deployment folder name." >&2; exit 1 ;;
esac
[[ "${release_id}" != *[[:cntrl:]]* ]] || {
  echo "Release ID must not contain control characters." >&2
  exit 1
}
[[ -f .release/build/release.json && -f dist/index.html ]] || {
  echo "Incomplete release. Run npm run build first." >&2
  exit 1
}
node scripts/release-files.mjs --verify "${release_id}" "${namespace}"
# The folder a host serves. Pages and redirects share it.
prefix="${release_id}"
redirect_target=("${release_id}")
if [[ "${namespace}" != prod ]]; then
  prefix="${namespace}"
  redirect_target=(--preview "${namespace}")
fi
# Checked again right before the upload: a production release always goes into
# a new folder, and nothing writes into an existing one.
if [[ "${namespace}" == prod ]]; then
  bash scripts/require-new-release-folder.sh "${release_id}" "${bucket}"
fi
if [[ "${3:-}" == "--dry-run" ]]; then
  echo "Would upload dist/ and release.json to s3://${bucket}/${prefix}/."
  if [[ "${namespace}" == prod ]]; then echo "Would select production release ${release_id}."; fi
  exit 0
fi

# macOS writes .DS_Store into any folder it shows; it is never uploaded.
export AWS_MAX_ATTEMPTS="${AWS_MAX_ATTEMPTS:-10}"
export AWS_RETRY_MODE="${AWS_RETRY_MODE:-adaptive}"
sync_files() {
  local attempt=1 code
  while true; do
    if aws s3 sync "$@" --only-show-errors; then return 0; else code=$?; fi
    if [[ "${attempt}" -ge "${SYNC_MAX_ATTEMPTS:-5}" ]]; then return "${code}"; fi
    sleep 10
    attempt=$((attempt + 1))
  done
}
# The Astro server bundle is build input, not a public site asset.
metadata="build-commit=${release_id},build-dirty=0"
# The folder becomes exactly this build. A production folder is always new. A
# preview folder is reused by its PR: the sync removes its redirects, which are
# written again below.
sync_files dist/ "s3://${bucket}/${prefix}/" --delete --exclude '.prerender/*' --exclude '.DS_Store' --exclude '*/.DS_Store' --cache-control no-cache --metadata "${metadata}"
# Writes the set deploy.sh checked, after the pages it points to.
node scripts/build-redirects.mjs "${redirect_target[@]}" --write
# release.json marks a complete release, so it is last. The sync above removed
# the one from the folder's earlier build.
aws s3 cp .release/build/release.json "s3://${bucket}/${prefix}/release.json" --cache-control no-cache --metadata "${metadata}" --only-show-errors
S3_BUCKET="${bucket}" bash scripts/promote.sh "${release_id}" "${namespace}"
