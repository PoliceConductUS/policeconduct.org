# Publish From Selected Agencies (website) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The website builds only what intake publishes: it calls intake's `refresh_site_projections(as_of)`, reads `page_path` and PR #99's `site_*` views, and its redirect check accepts a removed URL whose page aged out.

**Architecture:** One build-time call replaces the website's projection script; every loader reads intake's views; a related row links only when its `page_path` row is `published`. Two release files (`.release/refreshed-at`, `.release/page-path.json`) tie the build to one refresh and feed the redirect check.

**Tech Stack:** Node 26 ESM scripts with `node --test`, Astro + TypeScript loaders, `pg` through `src/lib/db.js` (`withDb`), Playwright e2e through `npm run test:e2e -- <spec>`.

**Spec:** `openspec/changes/publish-from-selected-agencies/brainstorm.md` (approved design), with `design.md`, `specs/**` and `tasks.md` in the same folder.

**Dependency:** Tasks 3 and later need the local database at `127.0.0.1:54322` as intake plan Task 16 Step 2 leaves it: intake branch `site-data-from-intake` with intake's `publish-from-selected-agencies` change applied, the four `StateFilingPeriod` rows entered, then the gated reset. Task 8 needs nothing more from intake: area kind and plural stay in `src/lib/data/administrative-area-kind.ts` (`design.md` "Readers"). This plan runs no reset. Tasks 1 and 2 need no database.

## Global Constraints

- The website reads intake's `site_*` views and `page_path` and decides nothing.
- No query reads or writes `build_page_payload`, `agency_zip_index` or `location_path_closure`.
- A route with a `page_path` row is built exactly when that row is `published`.
- A related row is a link when its `page_path` row, joined on `entity_kind`, `entity_id` and its own `page_type`, is `published`, and text otherwise.
- Missing required tables or fields fail the build; no silent fallbacks.
- Refresh date: `SITE_AS_OF` environment variable, or the UTC date when unset.
- First-deploy reason text, exact: `Not reached from a selected agency (publish-from-selected-agencies).`
- Each task ends with a Conventional Commit and `git town sync` on `ddl-openspec`. No new branches. No absolute home paths or personal data in any file.

## Review Focus

1. A prior sitemap entry is an absolute URL (the test helper's `sitemap()` writes `https://www.policeconduct.org` + path); the lookup compares its pathname with `page_path.path` exactly, never by prefix (Task 1 tests "a removed page whose own row is aged_out passes" and "a row is matched by exact path, not prefix").
2. A stale `.release/page-path.json` from an earlier build must not feed the check; `build-release.mjs` removes it at start (Task 2 test "stale release files are removed").
3. A malformed `SITE_AS_OF` makes Postgres raise; the build fails and writes no release files (Task 3 test "a refresh error writes no release files").
4. A `page/N/` page of a list that itself aged out passes through the list's `aged_out` row (Task 1 test "page of an aged-out list passes").
5. `.release/refreshed-at` missing when the guard runs fails the build rather than passing (Task 2 test "missing refreshed-at fails").

---

### Task 1: Redirect check reads the page list

**Files:**

- Modify: `scripts/verify-redirect-coverage.mjs`
- Test: `scripts/verify-redirect-coverage.test.mjs`

**Interfaces:**

- Consumes: `.release/page-path.json`, a JSON array of objects with at least `path` (string, `/…/`) and `status` (`"published"` or `"aged_out"`).
- Produces: nothing other tasks import.

- [ ] **Step 1: Write the failing tests**

Add a `pagePath` option to the `check(t, …)` helper: when an array, write it as `JSON.stringify(pagePath)` to `<cwd>/.release/page-path.json`; when a string, write it raw; when `null`, write nothing. Default `[]`. Add tests:

```js
test("a removed page whose own row is aged_out passes", async (t) => {
  const r = await check(t, {
    prior: ["/tx/a/b/agency-x/"],
    pagePath: [{ path: "/tx/a/b/agency-x/", status: "aged_out" }],
  });
  assert.equal(r.status, 0, r.stderr);
});
test("a removed list page whose own row is aged_out passes", async (t) => {
  const r = await check(t, {
    prior: ["/tx/a/b/civil-cases/"],
    pagePath: [{ path: "/tx/a/b/civil-cases/", status: "aged_out" }],
  });
  assert.equal(r.status, 0, r.stderr);
});
test("a removed published page fails", async (t) => {
  const r = await check(t, {
    prior: ["/tx/a/b/agency-x/"],
    pagePath: [{ path: "/tx/a/b/agency-x/", status: "published" }],
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\/tx\/a\/b\/agency-x\//);
});
test("a URL with no row fails", async (t) => {
  assert.equal((await check(t, { prior: ["/tx/a/b/agency-x/"] })).status, 1);
});
test("a missing page/2/ of a built list passes", async (t) => {
  const r = await check(t, {
    prior: ["/tx/reports/page/2/"],
    current: ["/", "/tx/reports/"],
    pagePath: [{ path: "/tx/reports/", status: "published" }],
  });
  assert.equal(r.status, 0, r.stderr);
});
test("page of an aged-out list passes", async (t) => {
  const r = await check(t, {
    prior: ["/tx/reports/page/2/"],
    pagePath: [{ path: "/tx/reports/", status: "aged_out" }],
  });
  assert.equal(r.status, 0, r.stderr);
});
test("a missing watch page of an aged_out case passes", async (t) => {
  const r = await check(t, {
    prior: ["/civil-cases/c/watch/abc123/"],
    pagePath: [{ path: "/civil-cases/c/", status: "aged_out" }],
  });
  assert.equal(r.status, 0, r.stderr);
});
test("a missing watch page of a published case fails", async (t) => {
  const r = await check(t, {
    prior: ["/civil-cases/c/watch/abc123/"],
    pagePath: [{ path: "/civil-cases/c/", status: "published" }],
  });
  assert.equal(r.status, 1);
});
test("a row is matched by exact path, not prefix", async (t) => {
  const r = await check(t, {
    prior: ["/tx/a/b/agency-x/"],
    pagePath: [{ path: "/tx/a/b/", status: "aged_out" }],
  });
  assert.equal(r.status, 1);
});
test("every failure is printed", async (t) => {
  const prior = Array.from({ length: 60 }, (_, i) => `/personnel/p-${i}/`);
  const r = await check(t, { prior });
  for (const p of prior)
    assert.match(r.stderr, new RegExp(p.replaceAll("/", "\\/")));
});
test("a missing page list fails", async (t) => {
  assert.equal(
    (await check(t, { pagePath: null, absences: [absence] })).status,
    1,
  );
});
test("a malformed page list fails", async (t) => {
  assert.equal(
    (await check(t, { pagePath: "{}", absences: [absence] })).status,
    1,
  );
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test scripts/verify-redirect-coverage.test.mjs`
Expected: the new tests FAIL (aged-out cases exit 1; the 60-failure test misses entries after 50; the missing-file tests exit 0).

- [ ] **Step 3: Implement in `scripts/verify-redirect-coverage.mjs`**

Add `loadPagePath()` reading `.release/page-path.json` relative to the working directory: throw unless it parses to an array whose entries have string `path` and `status` in `published`/`aged_out`; return `Map<path, status>`. Load it with the other inputs. In the prior-URL loop, after the redirect and absence checks, compute the page URL by removing one trailing `page/<digits>/` or `watch/<segment>/`; pass when the map gives `aged_out` for it, or when a `page/N/` was removed and the page URL is in `newPaths` or `hasGeneratedRoute`. Print every entry of `failures` (drop the 50 limit and the "… and N more" line). Update the header comment to name the new pass rules and `.release/page-path.json`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test scripts/verify-redirect-coverage.test.mjs`
Expected: PASS, all tests including the existing ones.

- [ ] **Step 5: Commit and sync**

```bash
git add scripts/verify-redirect-coverage.mjs scripts/verify-redirect-coverage.test.mjs
git commit -m "feat: pass removed URLs whose pages aged out in the redirect check"
git town sync
```

### Task 2: Build fails when another refresh ran

**Files:**

- Create: `scripts/verify-refresh-unchanged.mjs`, `scripts/verify-refresh-unchanged.test.mjs`
- Modify: `scripts/build-release.mjs`, `scripts/deploy-release-guard.test.mjs`, `package.json` (`test:redirects` adds `scripts/verify-refresh-unchanged.test.mjs`)

**Interfaces:**

- Consumes: `.release/refreshed-at` (the text of `refreshed_at`, trailing newline allowed); `public.site_refresh.refreshed_at` (timestamptz, one row), read as `refreshed_at::text`.
- Produces: `node scripts/verify-refresh-unchanged.mjs` exits 0 when equal, non-zero otherwise.

- [ ] **Step 1: Write the failing tests**

In `scripts/verify-refresh-unchanged.test.mjs`, copy the script into a temp `cwd/scripts/` and write a fake `cwd/src/lib/db.js` exporting `withDb = (run) => run({ query: async () => ({ rows: [{ refreshed_at: "<text>" }] }) })`, as `scripts/generate-redirect-map.test.mjs` does. Tests:

- "equal refreshed-at passes": file `2026-12-05 14:03:07.123456+00\n`, row `2026-12-05 14:03:07.123456+00` → exit 0.
- "changed refreshed-at fails": file `2026-12-05 14:03:07.123456+00\n`, row `2026-12-05 14:09:41.654321+00` → exit non-zero, stderr names both values.
- "missing refreshed-at fails": no file → exit non-zero.

In `scripts/deploy-release-guard.test.mjs`, in the successful-builds test and in the Sentry test ("a production release build is given the Sentry token…", which copies the real `build-release.mjs`), write `scripts/verify-refresh-unchanged.mjs`, before `initializeRepository`, as a stub `process.exit(Number(process.env.REFRESH_EXIT ?? 0))`, and add:

- "a failing refresh check fails the build": `build({ REFRESH_EXIT: "1" })` exits non-zero and leaves no `.release/id`.
- "stale release files are removed": write `.release/refreshed-at` and `.release/page-path.json` before a build whose `build:site` stub exits 1; after it, neither file exists.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test scripts/verify-refresh-unchanged.test.mjs scripts/deploy-release-guard.test.mjs`
Expected: FAIL (script missing; build-release does not call it or remove the files).

- [ ] **Step 3: Implement**

`scripts/verify-refresh-unchanged.mjs`: read `.release/refreshed-at`, query `select refreshed_at::text as refreshed_at from public.site_refresh` through `withDb`, throw with both values when they differ. In `scripts/build-release.mjs`, add `rmSync(".release/refreshed-at", { force: true })` and `rmSync(".release/page-path.json", { force: true })` beside the existing `rmSync` calls, and run `node scripts/verify-refresh-unchanged.mjs` after `scripts/write-release-news.mjs` and before `scripts/release-files.mjs`.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test scripts/verify-refresh-unchanged.test.mjs scripts/deploy-release-guard.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit and sync**

```bash
git add scripts/verify-refresh-unchanged.mjs scripts/verify-refresh-unchanged.test.mjs scripts/build-release.mjs scripts/deploy-release-guard.test.mjs package.json
git commit -m "feat: fail the build when another refresh replaced its data"
git town sync
```

### Task 3: Refresh caller

**Files:**

- Modify: `scripts/refresh-build-projections.mjs` (reduced to the call), `package.json` (`test:data` adds the new test)
- Create: `scripts/refresh-build-projections.test.mjs`

**Interfaces:**

- Consumes: `public.refresh_site_projections(as_of date) returns timestamptz`; `public.page_path` columns `path, page_type, entity_kind, entity_id, state_path, state_code, lastmod, status`.
- Produces: `.release/refreshed-at` and `.release/page-path.json` (read by Tasks 1 and 2).

- [ ] **Step 1: Write the failing tests** (fake `db.js` as in Task 2, recording each `sql` and `params`)
- "calls the refresh with SITE_AS_OF": env `SITE_AS_OF=2026-12-03` → first query is `select public.refresh_site_projections($1)::text as refreshed_at` with params `["2026-12-03"]`.
- "defaults to the UTC date": no `SITE_AS_OF` → param equals `new Date().toISOString().slice(0, 10)`.
- "writes release files when RELEASE_ID is set": fake returns `{ refreshed_at: "2026-12-05 14:03:07.123456+00" }` then two `page_path` rows → `.release/refreshed-at` is `2026-12-05 14:03:07.123456+00\n` and `.release/page-path.json` parses to those two rows.
- "writes no release files without RELEASE_ID".
- "a refresh error writes no release files": fake throws → exit non-zero, no `.release` files.
- "reads no dropped table": no recorded `sql` matches `/build_page_payload|agency_zip_index|location_path_closure/`.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test scripts/refresh-build-projections.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement**

Replace the script body with: resolve `asOf`, `withDb` → `select public.refresh_site_projections($1)::text as refreshed_at`; when `process.env.RELEASE_ID`, select every `page_path` row and write both files. Delete the `currentAssignmentSql` import and everything else in the file.

- [ ] **Step 4: Run the tests and the live call**

Run: `node --test scripts/refresh-build-projections.test.mjs` → PASS. Then `SITE_AS_OF=2026-12-03 node scripts/refresh-build-projections.mjs` → exits 0 against the prepared database.

- [ ] **Step 5: Commit and sync**

```bash
git add scripts/refresh-build-projections.mjs scripts/refresh-build-projections.test.mjs package.json
git commit -m "feat!: call intake's refresh_site_projections from the build"
git town sync
```

### Task 4: Schema contract, held counts and AGENTS.md

**Files:**

- Modify: `scripts/validate-schema-contract.mjs`, `src/lib/coverage/held-counts.js`, `src/lib/coverage/report.test.mjs`, `AGENTS.md`

**Interfaces:**

- Consumes: Task 3's refreshed database.
- Produces: none.

- [ ] **Step 1: Write the failing test** in `src/lib/coverage/report.test.mjs`: the held agency count query selects from `page_path` with `status = 'published'` and `page_type = 'agency'`, and no fixture or query names `build_page_payload` or `OPTIONAL.PAGE_PAYLOAD`.
- [ ] **Step 2: Run** `node --test "src/lib/coverage/*.test.mjs"` → FAIL; run `npm run validate:schema` → FAIL with "Missing required table" for the four materialized count views.
- [ ] **Step 3: Implement**: the contract reads columns from `pg_attribute` joined to `pg_class`/`pg_namespace` (`attnum > 0 and not attisdropped`), so relkinds `r`, `v` and `m` are found, and maps `attnotnull` to the `is_nullable` value the not-null check compares (`'NO'` when true); delete the `build_page_payload`, `agency_zip_index` and `location_path_closure` contracts. `held-counts.js` counts `published` `page_path` rows with `page_type = 'agency'`; delete the `OPTIONAL.PAGE_PAYLOAD` guard. In `AGENTS.md`, delete the build-projection exception and `build_page_payload.path` from the agency location rule.
- [ ] **Step 4: Run** `node --test "src/lib/coverage/*.test.mjs"` and `npm run validate:schema` → PASS.
- [ ] **Step 5: Commit and sync** — `fix: read materialized views in the schema contract and held counts from page_path`, then `git town sync`.

### Task 5: Redirect map targets published pages

**Files:**

- Modify: `scripts/generate-redirect-map.mjs`, `scripts/generate-redirect-map.test.mjs`

**Interfaces:**

- Consumes: `page_path` (`path`, `page_type`, `entity_kind`, `entity_id`, `status`).
- Produces: none.

- [ ] **Step 1: Write the failing tests**: change the fake `db.js` guard to require, in the agency, civil-case and report queries, an inner join to `page_path` on the row's `entity_kind` (`Agency`, `CivilCase`, `Review`) and `entity_id` with `status = 'published'`, and to reject `build_page_payload`. Existing fixed-redirect tests stay unchanged.
- [ ] **Step 2: Run** `node --test scripts/generate-redirect-map.test.mjs` → FAIL.
- [ ] **Step 3: Implement**: replace both `build_page_payload` joins with `page_path` joins filtered on `status = 'published'`, and add the same inner join to the `civilCaseRows` and `reportRows` queries, so their `watch/` redirects follow; agency identity still comes from `agency.location_path_id` joined to `location_path` and the stored slug. A workspace redirect whose destination is not built still stops the build (`scripts/workspace-redirects.mjs:70-73`): its destination must be a built route.
- [ ] **Step 4: Run** the same test → PASS.
- [ ] **Step 5: Commit and sync** — `feat: build redirect targets from published page_path rows`, then `git town sync`.

### Task 6: Annotations

Annotations come first: every record page renders `RecordDataNotes` → `loadDataAnnotations`, which reads `build_page_payload` today (`src/lib/data/data-annotations.ts:119`, `:170`), so no record page renders until this task lands.

**Files:**

- Modify: `src/lib/data/data-annotations.ts`, `src/lib/data/annotation-access.js`
- Test: `tests/unit/data-annotations.test.mjs`, `tests/e2e/data-annotations.spec.ts`

**Interfaces:**

- Consumes: `site_annotation` (`entity_kind`, `entity_id`, link url null unless it equals a `published` `page_path.path`), `page_path`.
- Produces: unchanged exported loader names.

- [ ] **Step 1: Write the failing tests**: remove the `currentAssignmentSql` and `NO_PERSONNEL` unit tests. In `tests/e2e/data-annotations.spec.ts` add "a data-annotations route exists only for a row with a published page", and "a stored annotation link to an unreached page or a page/N/ URL renders no link"; replace its `build_page_payload` queries (lines 83, 133, 575) with `page_path`.
- [ ] **Step 2: Run** `npm run test:annotations` → FAIL.
- [ ] **Step 3: Implement**: `data-annotations.ts` reads `site_annotation` and `page_path`; delete `currentAssignmentSql` and `NO_PERSONNEL`.
- [ ] **Step 4: Run** `npm run test:annotations` → PASS; `npm run validate:types` → 0 errors. The e2e spec runs in Task 11.
- [ ] **Step 5: Commit and sync** — `feat!: place annotations by published page_path rows`, then `git town sync`.

### Task 7: Agency and federal pages

**Files:**

- Modify: `src/lib/data/agencies.ts`, `src/lib/data/agency-detail.ts`, `src/lib/data/federal-agencies.ts`
- Test: `tests/e2e/civic-record-coverage.spec.ts`, `tests/e2e/federal-parent-links.spec.ts`

**Interfaces:**

- Consumes, per PR #99 `design.md` "Website follow-up per page type" items 3 and 7: `site_agency_page`, `site_agency_phone`, `site_assignment`, `site_report_page`, `site_civil_case_scope`, `site_agency_count`, `site_federal_agency_page`, `site_federal_branch`, `site_federal_agency_count`, `page_path`, `selected_agency(as_of)`, `site_refresh.as_of`.
- Produces: unchanged exported loader names and return types.

- [ ] **Step 1: Write the e2e tests**
- `civic-record-coverage.spec.ts`:
  - Rewrite "agency projections include only agencies with current personnel" (line 68) as "agency pages equal selected_agency": in SQL, the paths of `published` `page_path` rows with `page_type = 'agency'` equal `select lp.path || a.slug || '/' from selected_agency((select as_of from site_refresh)) a join location_path lp using (location_path_id)`. One selected agency's path returns 200; one `aged_out_agency` path returns 404.
  - Rewrite "agency without current personnel is omitted from place navigation", "excluded former agencies remain in personnel history without links to ungenerated pages" and "multi-agency personnel history lives on the profile, not an agencies subpage" to pick fixtures from `selected_agency` and `aged_out_agency` instead of `end_date is null`; replace every `build_page_payload` query with `page_path`.
  - Add "agency current and former counts count each person once" and "an unreached related row renders as text on an agency page": a case on an agency's `civil-cases/` list whose `page_path` row is not `published` shows its title with no link.
- `federal-parent-links.spec.ts`: superseded by intake `remove-federal-offices` (owner, 2026-12-12); the test is removed and "federal parents show every office and link each office with a published page" covers an office with no page. Original text: "every federal office has a page": in SQL, every `agency` with `parent_federal_agency_id` set has a `published` `page_path` row; one returns 200. Drop `end_date is null` (line 42) and the `build_page_payload` query (line 148).
- [ ] **Step 2: Implement**: each loader reads the views above in place of `build_page_payload`; delete the `current_personnel_count > 0` filters in `federal-agencies.ts`; related rows link by the Global Constraints rule.
- [ ] **Step 3: Run** `npm run validate:types` → 0 errors. The e2e specs run in Task 11.
- [ ] **Step 4: Commit and sync** — `feat!: read agency and federal pages from intake views`, then `git town sync`.

### Task 8: Locations, topics, home and sitemap

**Files:**

- Modify: `src/lib/data/build-payloads.ts`, `src/lib/data/civic-topic-records.ts`, `src/lib/sitemap-lastmod.js`, `src/lib/data/coverage.ts`
- Test: `tests/e2e/civic-index.spec.ts`, `tests/e2e/site-public-counts.spec.ts`

**Interfaces:**

- Consumes, per PR #99 `design.md` "Website follow-up per page type" items 1, 2, 4, 5 and 10: `site_location_page`, `site_location_count`, `site_topic_page`, `site_report_archive_page`, `site_report_archive_report`, `site_civil_case_scope` (`scope_path`, `civil_case_id`), `site_state_map`, `site_personnel_state_count`, `page_path`, `reached_record`. Area kind and plural stay in `src/lib/data/administrative-area-kind.ts`, which reads the Census name in `location_path.display_name` (`design.md` "Readers"); the database has no `administrative_area_kind`.
- Produces: unchanged exported loader names.

- [ ] **Step 1: Write the e2e tests**: replace `build_page_payload` queries with `page_path`; add "an empty list route is not built" (a location whose `civil-cases/` has an `aged_out` or no `page_path` row returns 404), "the page/N/ past the last page is not built", "each linked count equals its list", "home placements with unreached coverage_links are hidden", "/find-records/data.json holds reached rows only", and "sitemap lastmod comes from published page_path rows".
- [ ] **Step 2: Implement**: loaders read the views above. `civic-topic-records.ts` reads `site_civil_case_scope where scope_path = $1` in place of its own case SQL and `location_path_closure`. `build-payloads.ts` keeps taking `administrativeAreaKind` and `administrativeAreaPlural` from `administrative-area-kind.ts`. `sitemap-lastmod.js` reads `lastmod` from `published` `page_path` rows. `coverage.ts` agency and personnel paths read `page_path`, and its `coverage_homepage_placements` query joins `reached_record` (`table_name = 'public.coverage_links'`, `published`) on `coverage_links`.
- [ ] **Step 3: Run** `npm run validate:types` → 0 errors.
- [ ] **Step 4: Commit and sync** — `feat!: read location, topic and home data from intake views`, then `git town sync`.

### Task 9: Personnel pages

**Files:**

- Modify: `src/lib/data/personnel.ts`, `src/pages/personnel/[slug]/index.astro`, `src/pages/personnel/[slug]/[topic]/index.astro`, `src/components/CoverageLinks.astro`
- Test: `tests/e2e/employment-status.spec.ts`, `tests/e2e/personnel-arrest-profiles.spec.ts`

**Interfaces:**

- Consumes, per PR #99 `design.md` "Website follow-up per page type" item 6: `site_personnel_page`, `site_assignment`, `site_report_personnel`, `site_civil_case_scope`, `site_topic_page`, `site_personnel_listing`, `site_personnel_headline_assignment`, `site_agency_personnel_employment`, `page_path`.
- Produces: unchanged exported loader names.

- [ ] **Step 1: Write the e2e tests**: replace `build_page_payload` and `end_date is null` (including `personnel-arrest-profiles.spec.ts:212`) with `page_path` and `site_agency_personnel_employment`; add "/personnel/ lists only reached personnel with a Current row", "a person page exists exactly when its page_path row is published", "an unreached agency in a person's history renders as text", and "a reported separation on or after as-of is current until that date".
- [ ] **Step 2: Implement**: loaders and both `getStaticPaths` read the views above and `page_path`; delete `NO_PERSONNEL` from the four files.
- [ ] **Step 3: Run** `npm run validate:types` → 0 errors.
- [ ] **Step 4: Commit and sync** — `feat!: build personnel pages from page_path`, then `git town sync`.

### Task 10: Reports and civil cases

**Files:**

- Modify: `src/lib/report-detail.ts`, `src/lib/data/civil-litigation-detail.ts`, `src/lib/data/civil-cases.ts` (`loadCivilCaseList`), `src/pages/civil-cases/[slug]/index.astro`, `src/lib/data/build-payloads.ts` (`ReportSummaryPayload`), `src/lib/data/types.ts`, `src/lib/data/reports.ts`
- Test: `tests/e2e/report-pages.spec.ts`, `tests/e2e/civil-cases.spec.ts`, `scripts/report-detail.test.mjs`
- Delete: `scripts/verify-report-titles.mjs` and the `verify:report-titles` script in `package.json`. The script compared the title copied into `build_page_payload` with `reviews.title`; the report page now reads `reviews.title` itself, so no copy is left to compare.

**Interfaces:**

- Consumes, per PR #99 `design.md` "Website follow-up per page type" items 4 and 5: `site_report_page`, `site_report_personnel`, `site_civil_case_page`, `site_civil_case_personnel`, `site_civil_case_scope`, `page_path`.
- Produces: unchanged exported loader names; `ReportSummary` and `ReportSummaryPayload` lose `agencyName`, `agencySlug` and `agencyCanonicalPath`.

- [ ] **Step 1: Write the tests**: in `scripts/report-detail.test.mjs`, the fake client's query router (line 124) answers the new view queries and still throws on any other SQL. In the e2e specs replace `build_page_payload` with `page_path`; add "a report page exists exactly when its page_path row is published", "a report at a place with no page_path row keeps its stored path and shows the place as text", "an unreached officer or agency on a civil-case page renders as text", "a report's case link is text when the case is not published", "an unreached officer on a report renders as text", and "/civil-cases/ lists reached cases only".
- [ ] **Step 2: Run** `npm run test:data` → FAIL.
- [ ] **Step 3: Implement**: the loaders and the case page's `getStaticPaths` read the views above and `page_path`; delete `scripts/verify-report-titles.mjs` and its `package.json` script; delete the three agency fields from the report summary types and `reports.ts` (no page renders them).
- [ ] **Step 4: Run** `npm run test:data` and `npm run validate:types` → PASS.
- [ ] **Step 5: Commit and sync** — `feat!: build report and case pages from page_path`, then `git town sync`.

### Task 11: Licensing authorities, then every loader e2e spec

**Files:**

- Modify: `src/lib/data/licensing-authority.ts` (`loadStateAuthorityLink`, `loadStateAuthorityPaths`, `loadAuthorityRecords`), `src/components/LicensingAuthorityRecords.astro`
- Test: `tests/e2e/licensing-authority.spec.ts`

**Interfaces:**

- Consumes, per PR #99 `design.md` "Website follow-up per page type" item 8: `site_licensing_authority_page`, `site_licensing_authority_count`, `page_path`.
- Produces: unchanged exported loader names.

- [ ] **Step 1: Write the e2e tests**: "an authority route exists exactly when its page_path row is published"; "a person in an authority's discipline list links only when published".
- [ ] **Step 2: Implement**: the three loaders read the views above and `page_path`; the component renders unpublished people as text.
- [ ] **Step 3: Run every loader e2e spec**: `npm run test:e2e -- tests/e2e/data-annotations.spec.ts tests/e2e/civic-record-coverage.spec.ts tests/e2e/federal-parent-links.spec.ts tests/e2e/civic-index.spec.ts tests/e2e/site-public-counts.spec.ts tests/e2e/employment-status.spec.ts tests/e2e/personnel-arrest-profiles.spec.ts tests/e2e/report-pages.spec.ts tests/e2e/civil-cases.spec.ts tests/e2e/licensing-authority.spec.ts` → PASS. Fix any failure in the file of the task that owns it, and commit each fix with that task's scope.
- [ ] **Step 4: Commit and sync** — `feat!: build licensing authority pages from page_path`, then `git town sync`.

### Task 12: Documents and in-flight changes

**Files:**

- Modify: `scripts/EGM.md`, `src/EGM.md`, `src/components/EGM.md`, `src/lib/EGM.md`, `src/lib/data/EGM.md`, `src/lib/coverage/EGM.md`, `src/pages/personnel/[slug]/_EGM.md`, `src/pages/personnel/[slug]/[topic]/_EGM.md`, `docs/location-centric-build-projections-prompt.md`, `docs/place-first-navigation-implementation.md`; `openspec/changes/archive/2026-12-18-atomic-sha-deploys/{design.md,specs/shared-redirects/spec.md,tasks.md}`, `openspec/changes/agency-staff-other-job-cases/**`, `openspec/changes/fix-licensing-authority-annotations/**`, `openspec/changes/paginate-long-lists/design.md`, `openspec/changes/unify-header-search/**`, `openspec/changes/map-arrests-by-beat/tasks.md`

- [ ] **Step 1:** Rewrite the EGM.md lines on `build_page_payload` and today's refresh to name `page_path` and `refresh_site_projections(as_of)`, and delete the lines on `currentAssignmentSql` and `NO_PERSONNEL`; delete the dropped-table lines in the two `docs/` files.
- [ ] **Step 2:** `atomic-sha-deploys`: "Route coverage", "Redirect build", its `shared-redirects` delta and `tasks.md` carry Task 1's lookup and pass rules. `agency-staff-other-job-cases` reads intake's `site_agency_staff_other_civil_case` instead of its own SQL and `build_page_payload`, and carries the test "an agency with only other-job cases has a civil-cases page". `fix-licensing-authority-annotations` and `paginate-long-lists` read `page_path` and drop `NO_PERSONNEL`. `unify-header-search` and `map-arrests-by-beat` task 4.5 read `page_path`.
- [ ] **Step 3: Run** `grep -rn --exclude='*.test.mjs' "build_page_payload\|currentAssignmentSql\|NO_PERSONNEL" src scripts tests` → no output; `npm run validate:openspec` → valid; `grep -rn "build_page_payload" openspec/changes --include='*.md' | grep -v publish-from-selected-agencies | grep -v /archive/` → no output.
- [ ] **Step 4: Commit and sync** — `docs: point notes and in-flight changes at page_path`, then `git town sync`.

### Task 13: First deploy and final validation

**Files:**

- Modify: `route-absences.json`

- [ ] **Step 1:** Delete the 139 entries whose reason begins "The agency has no current personnel assignment"; commit `chore: drop route absences for the deleted current-personnel rule`; `git town sync`.
- [ ] **Step 2:** On the clean, committed head run `SITE_AS_OF=2026-12-03 npm run build` → exits 0.
- [ ] **Step 3:** Run `npm run validate:redirects`. Add one entry per failing URL with reason `Not reached from a selected agency (publish-from-selected-agencies).`; rerun `npm run validate:redirects` until it exits 0.
- [ ] **Step 4:** Commit `chore: record route absences for the first selected-agency deploy`; `git town sync`.
- [ ] **Step 5:** Run `npm run validate` on the final head → exits 0; record the head SHA, stage results, test counts and skips in `verify.md`. Production deploy (`npm run deploy -- prod` from `main` with the same `SITE_AS_OF`) happens after merge, on the owner's call.
