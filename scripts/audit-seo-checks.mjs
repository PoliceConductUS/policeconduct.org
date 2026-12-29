// Checks for audit-seo.mjs that a test can load: this file has no side
// effects on import.

export const CANONICAL_HOST = "https://www.policeconduct.org";

// Returns the errors for the robots.txt `Sitemap:` lines: none when one line
// names the production sitemap index.
export const robotsSitemapErrors = (robotsText) => {
  const sitemapUrls = robotsText.split(/\r?\n/).flatMap((line) => {
    const directive = line.trim().match(/^Sitemap:\s*(\S+)$/i);
    return directive ? [directive[1].toLowerCase()] : [];
  });
  if (sitemapUrls.includes(`${CANONICAL_HOST}/sitemap-index.xml`)) return [];
  return [
    `robots.txt sitemap line should point to ${CANONICAL_HOST}/sitemap-index.xml.`,
  ];
};
