# Verification: publish-from-selected-agencies

## Head

- Validated head: `d55d9c9` on branch `ddl-openspec`. Worktree clean when `npm run validate` ran. This file is the only later commit.
- Runtime: Node 26.13.1 (`mise.toml`). `npm ci` ran in this worktree before the build; `npm ls` reports no missing, invalid or extraneous packages.
- Environment: `SITE_AS_OF=2026-12-03`, `DATABASE_URL` pointing at the shared local database (127.0.0.1:54322).

## Build

- Command: `SITE_AS_OF=2026-12-03 npm run build` at `8c51df6`. Exit 0, no warnings. `dist/` and `.release/page-path.json` came from this build.
- The earlier build failure came from 117 `EGM.md` files under `src/pages/` that Astro routed. They are now `_EGM.md`.

## Redirect coverage

- Command: `npm run validate:redirects`. First run failed with 132 URLs (state `/licensing-authority/` pages and county/place `/civil-cases/` pages) that were in the prior sitemap and absent from this build.
- Each of the 132 URLs was checked against `public.page_path` with a read-only SELECT: none has a row, so none is published. One absence per URL was added with the reason `Not reached from a selected agency (publish-from-selected-agencies).`
- Rerun: exit 0. 175293 prior URLs, 175242 current routes, 23232 redirects, 0 prior URLs covered by redirect, 151 prior URLs accounted for as absent (404).
- `route-absences.json` has 702 entries (570 before this task's 132).

## Command: `npm run validate`

Run on `d55d9c9`. Exit code 0.

| Stage                          | Result                                              |
| ------------------------------ | --------------------------------------------------- |
| `format:check`                 | pass                                                |
| `lint` (eslint, sqlfluff)      | pass, no findings                                   |
| `validate:types` (astro check) | 359 files, 0 errors, 0 warnings, 0 hints            |
| `validate:shell`               | pass                                                |
| `validate:schema`              | pass, 35 public tables                              |
| `validate:openspec`            | 51 passed, 0 failed (4 warnings, 1 info; see below) |
| `scan:personal-data`           | 1629 files, 0 findings                              |
| `test`                         | pass; counts below                                  |

Test counts (`npm test`):

| Suite                 | Tests | Pass | Fail | Skipped |
| --------------------- | ----- | ---- | ---- | ------- |
| test:contacts         | 2     | 2    | 0    | 0       |
| test:annotations      | 17    | 17   | 0    | 0       |
| test:analytics-config | 19    | 19   | 0    | 0       |
| test:client           | 46    | 46   | 0    | 0       |
| test:redirects        | 169   | 169  | 0    | 0       |
| test:media            | 3     | 3    | 0    | 0       |
| test:lambda           | 48    | 48   | 0    | 0       |
| test:css              | 8     | 8    | 0    | 0       |
| test:personal-data    | 16    | 16   | 0    | 0       |
| test:data             | 31    | 31   | 0    | 0       |
| test:coverage         | 59    | 59   | 0    | 0       |
| test:e2e (Playwright) | 252   | 252  | 0    | 0       |
| test:infra            | 161   | 161  | 0    | 0       |
| test:audit            | 8     | 8    | 0    | 0       |

Skips: none. Every suite reports 0 skipped, and Playwright reports no skipped or flaky tests.

The ten loader e2e specs from Task 11 Step 3 ran together: 90 passed, 0 failed.

## Failures found and fixed on the way

- `civic-record-coverage.spec.ts` (cc0c904): fixture officers carried `slug`; the loader shape is `path` (since 4e29543). Fixture now uses `path` and covers an unpublished person (`path: null`, text with no link).
- `agency-discipline.spec.ts`, `licensing-authority-fixtures.spec.ts`: fixtures passed `slug` / `personnelSlug`; components link `path` / `personnelPath`. Fixtures now pass paths.
- `personnel-post-data.spec.ts`: it compared agency and assignment discipline counts to live rows inserted inside a rolled-back transaction. Those counts come from the `site_agency_page` and `site_assignment` materialized views. The test now compares the loader to the published view values. The per-person `disciplineCount` still compares to live links. The unused baseline query was removed.
- 262 tracked files under `.agents/skills/` failed `prettier --check` (50e5ce6, 79a0bd7). They are formatted now. One file needed a second pass because Prettier is not idempotent on it.

## Warnings and dispositions

- `validate:openspec` warnings (4): "Requirement text is very long (>500 characters)" in `agency-staff-other-job-cases` (2), `atomic-sha-deploys` shared-redirects delta (1) and spec `civil-case-content` (`requirements[2]`). None is in `publish-from-selected-agencies`, which validates clean. Open: they belong to other changes; splitting their requirements is a wording decision for their owners.
- `validate:openspec` info (1): `release-hosts` `deploy-hosting` delta would be refused at archive because its target spec does not exist. Open: it belongs to `release-hosts` and matters at archive time.
- Playwright dev-server output carries 11 `getStaticPaths()` "no matching static path" router warnings. Each comes from a test that requests a URL that must 404 (for example `/this-page-does-not-exist/`, `/ak/licensing-authority/`). Intended; no action.
- Playwright dev-server output carries two `console.error` lines from the contact-form test that mocks a submission failure and a verification-email failure. Intended; no action.
- Lambda test output prints a Google auth library notice about `fromJSON` credential configuration. Third-party notice, not from this repo's code; no action.

## Not done

- Production deploy (`npm run deploy -- prod` from `main` with `SITE_AS_OF=2026-12-03`) happens after merge, on the owner's call.
