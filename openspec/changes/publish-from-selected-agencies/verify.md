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
- 8.1 stays open. Everything it names holds except "reads `administrative_area_kind`": the database has no object or column of that name, and `design.md` records that the kind stays in `src/lib/data/administrative-area-kind.ts`. The task text and the design disagree; the owner decides which one changes.
- 10.1 stays open. Everything it names holds except `scripts/verify-report-titles.mjs`: PR #58 deleted that script with `build_page_payload`, which it checked, and nothing replaced it. The owner decides whether the task drops the script or a new check is written.
