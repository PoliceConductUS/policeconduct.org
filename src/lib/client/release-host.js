// A release host serves one release folder of the production site bucket:
// `<folder>.release.policeconduct.org`, where `<folder>` is the one label the
// CloudFront router accepts (1-63 lowercase letters, digits and internal
// hyphens). Analytics and Sentry stay off there.
const RELEASE_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.release\.policeconduct\.org$/;

export const isReleaseHost = (hostname) =>
  RELEASE_HOST_RE.test(String(hostname).toLowerCase());
