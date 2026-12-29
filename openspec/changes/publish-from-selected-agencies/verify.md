# Verification: publish-from-selected-agencies

## Head

- Validated head: `00c7382` on branch `ddl-openspec`. Worktree clean when the build and `npm run validate` ran. The only later commit records this file and `openspec/changes/archive/2026-12-18-release-hosts/verify.md`.
- Runtime: Node 26.13.1 (`mise.toml`). `npm ci` ran in this worktree before the build; `npm ls` reports no missing, invalid or extraneous packages.
- Environment: `SITE_AS_OF=2026-12-03`, `DATABASE_URL` pointing at the shared local database (127.0.0.1:54322).

## Build

- Command: `SITE_AS_OF=2026-12-03 npm run build` at `00c7382` (`DATABASE_URL` and `INTAKE_WORKSPACE` set). Exit 0, no warnings: 175391 HTML files, no inline CSS, 23232 redirects, critical CSS present. `dist/` and `.release/page-path.json` came from this build.
- Internal links: every `<a href="/...">` in the 175391 built HTML files was resolved against `dist/`; 0 point to a page that was not built. Before the final fix wave the same check found the `/personnel/` state links to 44 unbuilt state pages and `/federal/agencies/`.
- The earlier build failure came from 117 `EGM.md` files under `src/pages/` that Astro routed. They are now `_EGM.md`.

## Redirect coverage

- Command: `npm run validate:redirects`. First run failed with 132 URLs (state `/licensing-authority/` pages and county/place `/civil-cases/` pages) that were in the prior sitemap and absent from this build.
- Each of the 132 URLs was checked against `public.page_path` with a read-only SELECT: none has a row, so none is published. One absence per URL was added with the reason `Not reached from a selected agency (publish-from-selected-agencies).`
- Rerun: exit 0. 175293 prior URLs, 175242 current routes, 23232 redirects, 0 prior URLs covered by redirect, 151 prior URLs accounted for as absent (404).
- Final head `00c7382`: `npm run validate:redirects` exit 0 with the same counts.
- `route-absences.json` has 702 entries (570 before this task's 132).

## Command: `npm run validate`

Run on `00c7382`. Exit code 0.

| Stage                          | Result                                   |
| ------------------------------ | ---------------------------------------- |
| `format:check`                 | pass                                     |
| `lint` (eslint, sqlfluff)      | pass, no findings                        |
| `validate:types` (astro check) | 361 files, 0 errors, 0 warnings, 0 hints |
| `validate:shell`               | pass                                     |
| `validate:schema`              | pass, 35 public tables                   |
| `validate:openspec`            | 51 passed, 0 failed, 0 warnings, 0 info  |
| `scan:personal-data`           | 1633 files, 0 findings                   |
| `test`                         | pass; counts below                       |

Test counts (`npm test`):

| Suite                 | Tests | Pass | Fail | Skipped |
| --------------------- | ----- | ---- | ---- | ------- |
| test:contacts         | 2     | 2    | 0    | 0       |
| test:annotations      | 17    | 17   | 0    | 0       |
| test:analytics-config | 19    | 19   | 0    | 0       |
| test:client           | 48    | 48   | 0    | 0       |
| test:redirects        | 169   | 169  | 0    | 0       |
| test:media            | 3     | 3    | 0    | 0       |
| test:lambda           | 50    | 50   | 0    | 0       |
| test:css              | 8     | 8    | 0    | 0       |
| test:personal-data    | 16    | 16   | 0    | 0       |
| test:data             | 31    | 31   | 0    | 0       |
| test:coverage         | 59    | 59   | 0    | 0       |
| test:e2e (Playwright) | 270   | 270  | 0    | 0       |
| test:infra            | 165   | 165  | 0    | 0       |
| test:audit            | 8     | 8    | 0    | 0       |

Skips: none. Every suite reports 0 skipped, and Playwright reports no skipped or flaky tests.

The ten loader e2e specs from Task 11 Step 3 ran together: 90 passed, 0 failed.

## Failures found and fixed on the way

- `civic-record-coverage.spec.ts` (cc0c904): fixture officers carried `slug`; the loader shape is `path` (since 4e29543). Fixture now uses `path` and covers an unpublished person (`path: null`, text with no link).
- `agency-roster.spec.ts`, `licensing-authority-fixtures.spec.ts`: fixtures passed `slug` / `personnelSlug`; components link `path` / `personnelPath`. Fixtures now pass paths.
- `personnel-post-data.spec.ts` (ce480d2): the test inserts discipline rows in a rolled-back transaction, but the agency and assignment counts come from the `site_agency_page`, `site_personnel_page` and `site_assignment` materialized views. The test now runs a plain `REFRESH MATERIALIZED VIEW` on those three views inside the same transaction (after the inserts, and again after the links are removed). The original assertions are restored: the person's count is the baseline plus 2 and the agency totals equal live counts. The refresh takes an ACCESS EXCLUSIVE lock on each of the three views (and their indexes) until the rollback, about 30 ms in total. The rollback restores the published contents; checked afterwards that no fixture rows remain and `site_personnel_page` matches the live `discipline` table.
- Prettier and `.agents/skills`: 262 installed skill files fail `prettier --check`. The reformat commits were reverted (86b3de9, 7eb1237) so the files match 8d780ef exactly (`git diff 8d780ef HEAD -- .agents` is empty), and `.agents` is in `.prettierignore` (7ef2e6e). `npm run format:check` passes.

## Warnings and dispositions

- Playwright dev-server output carries 11 `getStaticPaths()` "no matching static path" router warnings. Each comes from a test that requests a URL that must 404 (for example `/this-page-does-not-exist/`, `/ak/licensing-authority/`). Intended; no action.
- Playwright dev-server output carries two `console.error` lines from the contact-form test that mocks a submission failure and a verification-email failure. Intended; no action.
- Lambda test output prints a Google auth library notice about `fromJSON` credential configuration. Third-party notice, not from this repo's code; no action.

## Not done

- Production deploy (`npm run deploy -- prod` from `main` with `SITE_AS_OF=2026-12-03`) happens after merge, on the owner's call.

## Tasks checked on branch `personnel-section-order` (2026-12-23)

Checked read-only against the code at `402d3c5` and the shared local database.

- 3.1, 4.1, 6.1, 7.1, 7.2, 9.1, 12.1: the code meets each task's text. `npm run validate:openspec`: 53 passed, 0 failed.
- 11.1: `loadStateAuthorityLink`, `loadStateAuthorityPaths` and `loadAuthorityRecords` join published `page_path` rows, and `src/components/LicensingAuthorityRecords.astro` links a person only when `personnelPath` is set. The loader e2e specs of tasks 6 to 11 passed in the full `npm run validate` on `402d3c5` (exit 0; Playwright 319 passed, 0 failed, 0 skipped).
- 8.1 was left open here because its text said the site "reads `administrative_area_kind`". Closed below under "Design drift fixed".
- 10.1 was left open here because its text named `scripts/verify-report-titles.mjs`. Closed below under "Design drift fixed".

## Design drift fixed (owner ruling, 2026-12-23)

Owner, 2026-12-23: "design may have drifted, the goal is to bring the design inline with the current archatecture/implementation" and "fix design drift". Tasks 8.1 and 10.1, and the matching lines of `plan.md` (the dependency line, Task 8 and Task 10), now say what policeconduct.org does. No code changed. Checked on branch `personnel-section-order` (policeconduct.org) against the shared local database.

- 8.1, area kind. `select table_name, column_name from information_schema.columns where column_name ilike '%administrative_area_kind%' or table_name ilike '%administrative_area_kind%'` returns no rows, and `pg_class` has no relation of that name. `src/lib/data/build-payloads.ts` imports `administrativeAreaKindFor` and the plural functions from `src/lib/data/administrative-area-kind.ts`, whose comment reads "The kind comes from the Census name stored in location_path.display_name". `design.md` "Readers" already said so; the task and the plan now agree with it.
- 8.1, the rest. `build-payloads.ts` reads `public.site_location_page`, `site_topic_page`, `site_report_archive_page`, `site_report_archive_report` and `site_state_map`; `civic-topic-records.ts` reads `public.site_civil_case_scope` `where scope.scope_path = $1`; `src/lib/sitemap-lastmod.js` reads `public.page_path where status = 'published'`; `src/lib/data/coverage.ts` left-joins published `page_path` rows for its paths and joins `public.reached_record` to `coverage_homepage_placements`. `tests/e2e/civic-index.spec.ts` and `tests/e2e/site-public-counts.spec.ts` hold no `build_page_payload` query.
- 10.1, the deleted script. `git log -- scripts/verify-report-titles.mjs` ends at `f7c64b94` (PR #58), which deleted the file and the `verify:report-titles` line of `package.json`. The script selected `payload.payload->>'title'` from `public.build_page_payload` and compared it with `reviews.title`. `src/lib/report-detail.ts` now joins `public.site_report_page` to `public.reviews` and to the report's published `page_path` row, so the page shows the stored title and no copy exists.
- 10.1, the rest. `src/lib/data/civil-litigation-detail.ts` reads `site_civil_case_page` and `site_civil_case_personnel` with `page_path`; `loadCivilCaseList` (`src/lib/data/civil-cases.ts`) reads `site_civil_case_page` joined to `page_path`; `src/pages/civil-cases/[slug]/index.astro` lists its paths from `loadCivilCaseList` and reloads the case by `/civil-cases/<slug>/`. `ReportSummary` (`src/lib/data/types.ts`) and `ReportSummaryPayload` (`src/lib/data/build-payloads.ts`) have no `agencyName`, `agencySlug` or `agencyCanonicalPath`. `scripts/report-detail.test.mjs` asserts that no query names `build_page_payload`; `tests/e2e/report-pages.spec.ts` and `tests/e2e/civil-cases.spec.ts` hold no `build_page_payload` query.
- `mise exec -- npm run validate` on `5ff27cece401d356bb9df5b79db07b280c83eb2a` (the commit that holds these text changes), 2026-12-23: exit 0; `validate:openspec` 53 passed, 0 failed; `test:e2e` 319 passed, 0 failed, 0 skipped. The full record is in `openspec/changes/fix-pr-checks/verify.md`.
