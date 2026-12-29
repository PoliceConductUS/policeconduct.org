## Why

Four definitions of "current" decide which agencies get pages today: intake import, the website's `scripts/refresh-build-projections.mjs` (`currentAssignmentSql`), PR #99's `site_agency_page_selection`, and `end_date is null` in e2e tests. They disagree, and import drops records for good. The product owner wants the site to show the agencies a resident can still act on: an agency with a `Current` row, or a `Former` row that ended within the state's Section 1983 filing period, plus every federal office. Intake now owns that rule and the walk from it (see `brainstorm.md`); the website reads the result and decides nothing.

## What Changes

**Build refresh**

- From: `scripts/refresh-build-projections.mjs` computes `build_page_payload`, `agency_zip_index` and `location_path_closure` with its own current-assignment rule.
- To: it calls intake's `public.refresh_site_projections($1)` with `SITE_AS_OF` or the UTC date, and under `npm run build` writes `.release/refreshed-at` and `.release/page-path.json`. `scripts/verify-refresh-unchanged.mjs` fails the build when another refresh ran during it.
- Impact: breaking; the website builds only against intake with this change and PR #99.

**Which pages exist**

- From: agencies with an assignment with no end date; every report, case and licensing authority.
- To: a route with a `page_path` row is built exactly when that row is `published`; lists, counts and links hold reached rows only; unreached related rows render as text.
- Impact: breaking; pages for unreached rows stop being built.

**Redirect check**

- From: every removed prior-sitemap URL needs a redirect or a `route-absences.json` entry.
- To: a removed URL also passes when its `page_path` row in `.release/page-path.json` is `aged_out`, or when it is a `page/N/` page of a list page still built. Every failure is printed.
- Impact: non-breaking for deploys; the first deploy adds one `route-absences.json` entry per failing URL.

**Removed**: `build_page_payload` and its readers, `currentAssignmentSql`, `NO_PERSONNEL`, the federal `current_personnel_count > 0` filters, and the 139 `route-absences.json` entries whose reason begins "The agency has no current personnel assignment".

No backward compatibility is kept.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `current-schema-consumers`: the build calls `refresh_site_projections(as_of)`, reads intake's `site_*` views and `page_path`, and fails when the refresh changed during the build; a federal office has a page when intake selects it (superseded by intake `remove-federal-offices`, owner, 2026-12-12: the original text said every federal office has a page).
- `public-record-coverage`: an agency page exists when `page_path` says so, not when an assignment has no end date.
- `agency-browsing`: agency pages follow `page_path`; personnel history links an agency only when its page is published.
- `annotation-employment`: employment status comes from intake's `employment_status()` at the refresh's as-of date; an end on or after as-of is `Current`.
- `public-data-annotations`: annotation links and routes follow published `page_path` rows; `NO_PERSONNEL` is removed.
- `civic-index-pages`: lists and counts hold reached rows only; empty list routes are not built; a linked count equals its list.
- `report-pages`: report pages exist only for reached reports; related rows link only when reached.
- `report-case-links`: a report's case link renders only when the case is reached, and as text otherwise.
- `state-licensing-authority`: authority routes exist only for reached authorities; people link only when published.
- `shared-redirects`: the redirect check's input, exact lookup and pass rules; the redirect map's target rule.

## Impact

- Reads: `public.page_path` (`path`, `page_type`, `entity_kind`, `entity_id`, `state_path`, `state_code`, `lastmod`, `status`), `public.site_refresh` (`refreshed_at`, `as_of`), `public.reached_record` (`published`), and PR #99's `site_*` views, all in the intake repository.
- Code: `scripts/refresh-build-projections.mjs`, `scripts/build-release.mjs`, new `scripts/verify-refresh-unchanged.mjs`, `scripts/validate-schema-contract.mjs`, `scripts/generate-redirect-map.mjs`, `scripts/verify-redirect-coverage.mjs`, `scripts/verify-report-titles.mjs`, `src/lib/coverage/held-counts.js`, the loaders in `src/lib/data/`, `src/lib/report-detail.ts`, `src/lib/sitemap-lastmod.js`, the personnel, civil-case and licensing-authority pages, `route-absences.json`, `AGENTS.md`, EGM.md files.
- In-flight changes rewritten: `atomic-sha-deploys`, `agency-staff-other-job-cases`, `fix-licensing-authority-annotations`, `paginate-long-lists`, `unify-header-search`, `map-arrests-by-beat`.
- Merge order: intake PR #99 (branch `site-data-from-intake`) first, then this branch.
- No public-trust or positive-deviance claim is made.
