## Context

`brainstorm.md` is the approved design for both repositories. This file covers the [website] part only and names the brainstorm section that holds each rule; it does not restate them.

The website's build refresh, `scripts/refresh-build-projections.mjs`, computes `build_page_payload`, `agency_zip_index` and `location_path_closure` itself and applies its own current-assignment rule (`currentAssignmentSql`). Intake now selects agencies, walks the approved graph and publishes `page_path` and PR #99's `site_*` views ("The agency rule", "The graph", "The refresh", "What is published"). The website reads them.

## Goals / Non-Goals

**Goals:**

- The website reads intake's `site_*` views and `page_path` and decides nothing.
- A build refreshes intake's projections once, for one as-of date, and fails when another refresh ran before it finished.
- The redirect check accepts a removed URL whose page aged out, and nothing else beyond today's rules and the `page/N/` exception.

**Non-Goals:**

- Selection, the walk, counts and `lastmod`: intake computes them.
- The redirect build of `atomic-sha-deploys`; only its text changes, to carry the same check rules.
- Any change to page design or copy.

## Decisions

- **Caller.** `scripts/refresh-build-projections.mjs` becomes one call, `select public.refresh_site_projections($1)`, with `$1` the `SITE_AS_OF` environment variable or the UTC date. When `RELEASE_ID` is set it writes the returned `refreshed_at` to `.release/refreshed-at` and every `page_path` row, as a JSON array of objects with the row's columns, to `.release/page-path.json`. `scripts/build-release.mjs` removes both files at start with `.release/id` and `.release/data`, and runs the new `scripts/verify-refresh-unchanged.mjs` after `scripts/write-release-news.mjs` and before writing `.release/id`. A separate script lets `scripts/deploy-release-guard.test.mjs` stub it as it stubs `write-release-news.mjs`. ("The refresh", Caller.)
- **Readers.** Every `build_page_payload` reader moves to the `site_*` page views and `page_path`; every query that gives every row a page reads `page_path`; `currentAssignmentSql`, `NO_PERSONNEL` and the federal `current_personnel_count > 0` filters are deleted. The file list is "Website changes" in `brainstorm.md`; each loader's views are PR #99 `design.md` "Website follow-up per page type". Area kind and plural stay in the site rule `src/lib/data/administrative-area-kind.ts`, which reads the Census name in `location_path.display_name` (owner ruling, ledger Task 8: no wording change). The report summary's single-agency fields are deleted. `data-annotations.ts` switches first, because every record page renders its annotations.
- **Related rows.** A related row is a link when its `page_path` row, joined on `entity_kind`, `entity_id` and its own `page_type`, is `published`, and text otherwise ("What is published", `page_path`).
- **Schema contract.** `scripts/validate-schema-contract.mjs` reads columns from `pg_attribute`, so the materialized count views are found, and drops the three tables' contracts.
- **Redirect map.** `scripts/generate-redirect-map.mjs` reads `page_path`; a redirect built from database rows targets only the path of a `published` row or a `watch/` page under one; fixed redirects are unchanged.
- **Redirect check.** `scripts/verify-redirect-coverage.mjs` reads `.release/page-path.json`; a missing or malformed file fails. For each prior-sitemap URL not built, not redirected and not in `route-absences.json`, it drops a trailing `page/N/` or `watch/{videoId}/`, finds the row whose `path` equals that pathname, and passes when its `status` is `aged_out`, or when the URL was a `page/N/` page whose list page is built. It prints every failure.
- **First deploy.** `SITE_AS_OF=<date> npm run build`, `npm run validate:redirects`, one `route-absences.json` entry per failing URL with the reason "Not reached from a selected agency (publish-from-selected-agencies).", commit, merge, then `npm run deploy -- prod` from `main` with the same `SITE_AS_OF`. The 139 entries whose reason begins "The agency has no current personnel assignment" are deleted.

## Risks / Trade-offs

- [The shared local database is refreshed by other worktrees mid-build] → `scripts/verify-refresh-unchanged.mjs` fails the build.
- [The website cannot build until intake's change is in the database] → merge order: intake PR #99 first; the old website fails against the new schema by design.
- [An agency whose only rows are `Former` with an unknown end stops being selected] → the redirect check fails its URLs and they get `route-absences.json` entries by hand (owner decision, 2026-12-04).
