// Checks a redirect set before the redirect build writes it. See "Coverage
// check" in openspec/changes/atomic-sha-deploys/design.md.

// Every reason a www sitemap path may return 404 without a redirect.
export const NO_TARGET_REASONS = {
  excluded: "listed in route-absences.json",
  agedOut: "the page aged out",
  oldVideo: "old video page",
  numberedList: "numbered list page with no match",
  missingOnWww: "old page returns 404 on www",
  recordGone: "record not in the target",
  ownerNone: "owner answered none",
};

/**
 * @param {{
 *   sitemapPaths: Iterable<string>,
 *   redirects: Map<string, string>,
 *   noTarget: Map<string, keyof typeof NO_TARGET_REASONS>,
 *   exclusions: Set<string>,
 *   isPage: (path: string) => boolean,
 *   statusByPath: Map<string, string>,
 * }} input
 * @returns {string[]} one line for each failure
 */
export function checkRedirects({
  sitemapPaths,
  redirects,
  noTarget,
  exclusions,
  isPage,
  statusByPath,
}) {
  const failures = [];
  for (const [from, to] of redirects) {
    if (!isPage(to))
      failures.push(`redirect ${from} -> ${to}: the target is not a page`);
    if (redirects.has(to))
      failures.push(`redirect ${from} -> ${to}: the target is an old path`);
    if (isPage(from))
      failures.push(`redirect ${from} -> ${to}: the old path is a page`);
    if (exclusions.has(from))
      failures.push(`redirect ${from} -> ${to}: the old path is excluded`);
  }
  for (const path of sitemapPaths) {
    if (isPage(path) || redirects.has(path)) continue;
    const reason = noTarget.get(path);
    if (reason === undefined)
      failures.push(`${path}: no page, no redirect and no reason`);
    else if (reason !== "excluded" && statusByPath.get(path) === "published")
      failures.push(`${path}: the build has no page for a published row`);
  }
  return failures;
}
