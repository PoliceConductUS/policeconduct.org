#!/usr/bin/env bash
# Called after verification, with the public and private buckets for this host.
set -euo pipefail
namespace="${1:?deployment target}"
bucket="${2:?site bucket}"
private_bucket="${3:?release data bucket}"
store="${4:?release pointer store}"
release_id="$(cat .release/id)"
case "${release_id}" in
  ""|.|..|*/*|*\\*) echo "Expected a single deployment folder name." >&2; exit 1 ;;
esac
[[ "${release_id}" != *[[:cntrl:]]* ]] || {
  echo "Release ID must not contain control characters." >&2
  exit 1
}
[[ -f .release/data/index.json && -f .release/data/dynamic.json && -f .release/data/alias.json && -f dist/index.html ]] || {
  echo "Incomplete release. Run npm run build first." >&2
  exit 1
}
node scripts/release-files.mjs --verify "${release_id}" "${namespace}"
prefix="${release_id}"
build_sync_options=(--no-overwrite)
if [[ "${namespace}" != prod ]]; then
  # Named preview hosts serve their own folder and are updated in place.
  prefix="${namespace}"
  build_sync_options=(--delete)
fi
if [[ "${5:-}" == "--dry-run" ]]; then
  echo "Would upload dist/ to s3://${bucket}/${prefix}/build/ and .release/data/ to s3://${private_bucket}/builds/${release_id}/data/."
  if [[ "${namespace}" == prod ]]; then echo "Would select production release ${release_id}."; fi
  exit 0
fi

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
sync_files dist/ "s3://${bucket}/${prefix}/build/" "${build_sync_options[@]}" --exclude '.prerender/*' --cache-control no-cache --metadata "${metadata}"
sync_files .release/data/ "s3://${private_bucket}/builds/${release_id}/data/" --no-overwrite --exclude dynamic.json
# The roster is also the completed-release marker. Upload last.
sync_files .release/data/ "s3://${private_bucket}/builds/${release_id}/data/" --no-overwrite --exclude '*' --include dynamic.json
if [[ "${namespace}" == prod ]]; then
  # Writes the set deploy.sh checked, after the pages it points to.
  S3_BUCKET="${bucket}" node scripts/build-redirects.mjs "${release_id}" --write
fi
S3_BUCKET="${bucket}" KVS_ARN="${store}" RELEASE_DATA_BUCKET="${private_bucket}" \
  bash scripts/promote.sh "${release_id}" "${namespace}"
