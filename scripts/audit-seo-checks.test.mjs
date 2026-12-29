import assert from "node:assert/strict";
import { test } from "node:test";
import { CANONICAL_HOST, robotsSitemapErrors } from "./audit-seo-checks.mjs";

const CANONICAL_SITEMAP_URL = `${CANONICAL_HOST}/sitemap-index.xml`;
const EXPECTED_ERROR =
  "robots.txt sitemap line should point to https://www.policeconduct.org/sitemap-index.xml.";

const robots = (...lines) => ["User-agent: *", "Allow: /", ...lines].join("\n");

test("the canonical sitemap URL passes", () => {
  assert.deepEqual(
    robotsSitemapErrors(robots(`Sitemap: ${CANONICAL_SITEMAP_URL}`)),
    [],
  );
});

test("a mixed-case Sitemap: label passes", () => {
  assert.deepEqual(
    robotsSitemapErrors(robots(`sItEmAp: ${CANONICAL_SITEMAP_URL}`)),
    [],
  );
});

test("an all-uppercase URL passes", () => {
  assert.deepEqual(
    robotsSitemapErrors(
      robots(`Sitemap: ${CANONICAL_SITEMAP_URL.toUpperCase()}`),
    ),
    [],
  );
});

test("CRLF line endings pass", () => {
  assert.deepEqual(
    robotsSitemapErrors(
      `User-agent: *\r\nAllow: /\r\nSitemap: ${CANONICAL_SITEMAP_URL}\r\n`,
    ),
    [],
  );
});

test("several Sitemap: lines with one canonical pass", () => {
  assert.deepEqual(
    robotsSitemapErrors(
      robots(
        "Sitemap: https://example.com/sitemap.xml",
        `Sitemap: ${CANONICAL_SITEMAP_URL}`,
        "Sitemap: https://example.org/sitemap-index.xml",
      ),
    ),
    [],
  );
});

test("a host with other characters in place of the dots fails", () => {
  assert.deepEqual(
    robotsSitemapErrors(
      robots("Sitemap: https://wwwXpoliceconductYorg/sitemap-index.xml"),
    ),
    [EXPECTED_ERROR],
  );
});

test("a host that only starts with the canonical host fails", () => {
  assert.deepEqual(
    robotsSitemapErrors(
      robots(
        "Sitemap: https://www.policeconduct.org.example.com/sitemap-index.xml",
      ),
    ),
    [EXPECTED_ERROR],
  );
});

test("a line with the URL but no Sitemap: label fails", () => {
  assert.deepEqual(robotsSitemapErrors(robots(CANONICAL_SITEMAP_URL)), [
    EXPECTED_ERROR,
  ]);
});
