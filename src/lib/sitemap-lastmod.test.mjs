import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildSitemapLastmodMapFromRows,
  publishedPagePathSql,
} from "./sitemap-lastmod.js";

test("the sitemap query reads only published page_path rows", () => {
  assert.match(publishedPagePathSql, /from public\.page_path/);
  assert.match(publishedPagePathSql, /status = 'published'/);
});

test("each path takes its own lastmod and the latest wins for a state, personnel and home", () => {
  const map = buildSitemapLastmodMapFromRows([
    {
      path: "/tx/",
      page_type: "location",
      state_path: "/tx/",
      lastmod: "2026-01-01T00:00:00Z",
    },
    {
      path: "/tx/dallas-county/",
      page_type: "location",
      state_path: "/tx/",
      lastmod: "2026-03-01T00:00:00Z",
    },
    {
      path: "/personnel/a/",
      page_type: "personnel",
      state_path: null,
      lastmod: "2026-02-01T00:00:00Z",
    },
    {
      path: "/federal/x/",
      page_type: "federal_agency",
      state_path: null,
      lastmod: "2026-01-15T00:00:00Z",
    },
  ]);
  const iso = (path) => map.get(path)?.toISOString();
  assert.equal(iso("/tx/dallas-county/"), "2026-03-01T00:00:00.000Z");
  assert.equal(iso("/tx/"), "2026-03-01T00:00:00.000Z");
  assert.equal(iso("/personnel/"), "2026-02-01T00:00:00.000Z");
  assert.equal(iso("/federal/"), "2026-01-15T00:00:00.000Z");
  assert.equal(iso("/"), "2026-03-01T00:00:00.000Z");
});

test("a path with no published row has no lastmod", () => {
  assert.equal(buildSitemapLastmodMapFromRows([]).has("/tx/"), false);
});
