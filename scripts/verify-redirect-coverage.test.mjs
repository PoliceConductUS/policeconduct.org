import assert from "node:assert/strict";
import test from "node:test";
import {
  checkRedirects,
  NO_TARGET_REASONS,
} from "./verify-redirect-coverage.mjs";

const check = ({
  sitemapPaths = [],
  pages = ["/", "/new/"],
  redirects = {},
  noTarget = {},
  exclusions = [],
  rows = {},
} = {}) =>
  checkRedirects({
    sitemapPaths,
    redirects: new Map(Object.entries(redirects)),
    noTarget: new Map(Object.entries(noTarget)),
    exclusions: new Set(exclusions),
    isPage: (path) => pages.includes(path),
    statusByPath: new Map(Object.entries(rows)),
  });

test("a path passes with a page, a redirect or a reason", () => {
  assert.deepEqual(
    check({
      sitemapPaths: ["/", "/old/", "/gone/"],
      redirects: { "/old/": "/new/" },
      noTarget: { "/gone/": "agedOut" },
      rows: { "/gone/": "aged_out" },
    }),
    [],
  );
});

test("a path without any of them fails by name, and every failure is listed", () => {
  assert.deepEqual(check({ sitemapPaths: ["/a/", "/b/", "/b/reports/"] }), [
    "/a/: no page, no redirect and no reason",
    "/b/: no page, no redirect and no reason",
    "/b/reports/: no page, no redirect and no reason",
  ]);
});

for (const [name, input, message] of [
  [
    "a target that is not a page",
    { redirects: { "/old/": "/gone/" } },
    /the target is not a page/,
  ],
  [
    "a chain",
    { redirects: { "/old/": "/new/", "/new/": "/" } },
    /the target is an old path/,
  ],
  [
    "an old path that is a page",
    { redirects: { "/new/": "/" } },
    /the old path is a page/,
  ],
  [
    "an excluded old path",
    { redirects: { "/old/": "/new/" }, exclusions: ["/old/"] },
    /the old path is excluded/,
  ],
]) {
  test(`${name} fails even when the sitemap does not list it`, () => {
    assert.match(check(input).join("\n"), message);
  });
}

for (const reason of Object.keys(NO_TARGET_REASONS)) {
  test(`a published row without a page ${reason === "excluded" ? "passes" : "fails"} with the reason ${reason}`, () => {
    const failures = check({
      sitemapPaths: ["/gone/"],
      noTarget: { "/gone/": reason },
      rows: { "/gone/": "published" },
    });
    assert.equal(failures.length, reason === "excluded" ? 0 : 1);
  });
}
