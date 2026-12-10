#!/usr/bin/env bash
# Select a completed release (including a previously promoted release).
# Usage: promote.sh <release-id> [namespace]
# The namespace is prod (the default) or a preview host label; it names the
# folder the release is served from. Only prod selects the live release and
# replaces the bucket-root 404 page.
set -euo pipefail

release_id="${1:?usage: promote.sh <release-id> [namespace]}"
namespace="${2:-prod}"
: "${S3_BUCKET:?S3_BUCKET is required}"
: "${RELEASE_DATA_BUCKET:?RELEASE_DATA_BUCKET is required}"
: "${KVS_ARN:?KVS_ARN is required}"
: "${CLOUDFRONT_DIST_ID:?CLOUDFRONT_DIST_ID is required}"
[[ "${namespace}" == prod || "${namespace}" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$ ]] || {
  echo "Expected namespace prod or a label of lowercase letters, digits and hyphens, starting and ending with a letter or digit, at most 63 characters." >&2
  exit 1
}
case "${release_id}" in
  ""|.|..|*/*|*\\*) echo "Expected a single deployment folder name." >&2; exit 1 ;;
esac
[[ "${release_id}" != *[[:cntrl:]]* ]] || {
  echo "Release ID must not contain control characters." >&2
  exit 1
}
prefix="${release_id}"
if [[ "${namespace}" != prod ]]; then prefix="${namespace}"; fi
aws s3api head-object --bucket "${RELEASE_DATA_BUCKET}" --key "builds/${release_id}/data/dynamic.json" >/dev/null
aws s3api head-object --bucket "${S3_BUCKET}" --key "${prefix}/build/index.html" >/dev/null
if [[ "${namespace}" == prod ]]; then
  # The redirect build writes this list last, so it marks a complete set.
  aws s3api head-object --bucket "${S3_BUCKET}" --key "${prefix}/redirect/_redirect-map.json" >/dev/null

  # CloudFront fetches its configured error document directly from the origin.
  aws s3 cp "s3://${S3_BUCKET}/${prefix}/build/404.html" "s3://${S3_BUCKET}/404.html" --only-show-errors
  etag="$(aws cloudfront-keyvaluestore describe-key-value-store --kvs-arn "${KVS_ARN}" --query ETag --output text)"
  aws cloudfront-keyvaluestore update-keys --kvs-arn "${KVS_ARN}" --if-match "${etag}" --puts "$(node -e 'console.log(JSON.stringify([{Key:"current",Value:process.argv[1]}]))' "${release_id}")"
fi
aws cloudfront create-invalidation --distribution-id "${CLOUDFRONT_DIST_ID}" --paths '/*' >/dev/null
echo "Published ${release_id} at ${prefix} for ${namespace}."
