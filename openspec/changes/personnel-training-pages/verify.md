# Verification: personnel-training-pages

## Environment

- Head: `78ceb0f`, branch `personnel-section-order`, PR #70. The commit that records this file changes only `verify.md`.
- Node `v26.15.1` through `mise exec`, as `mise.toml` pins. `npm ci` exit 0; `npm ls --depth=0` exit 0 (installed packages match `package-lock.json`).
- Database: the shared local database at `127.0.0.1:54322`, `DATABASE_URL` from the repo `.env`. Loaded on 2026-12-22 (UTC) by `mise exec -- npm run cli -- data reset --no-acquire` in intake (it rebuilds every source from the acquisitions already in the workspace, with no new download), then intake migration `20261222000000_site_topic_page_course_count.sql` applied with `supabase migration up`. Intake branch `publish-training-topic`, PR #106 (open), head `dda2dfa`.

## Data

Read with `psql` after the build's refresh:

- `select count(*), sum(record_count), count(*) filter (where record_count > 50) from public.site_topic_page where topic = 'training'`: 10,767 rows, 1,801,442 courses, 9,369 rows above `PAGE_SIZE` (50), which get later pages.
- `select status, count(*) from public.page_path where path like '/personnel/%/training/' group by 1`: 10,767, all `published`.
- The proposal's 10,840 people with courses counts every person; 73 of them are outside `reached_record` and get no training route.
- Refreshing `site_topic_page` took 0.41 s; before `20261222000000` it ran more than 12 minutes.

## `npm run validate` on `78ceb0f`

Exit code 0, run on 2026-12-22 (UTC) with no other test or build running.

| Stage                                                                                               | Result                                                                                                                              |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `format:check`, `lint`                                                                              | passed                                                                                                                              |
| `validate:types` (`astro check`)                                                                    | 0 errors, 0 warnings, 0 hints                                                                                                       |
| `validate:shell`                                                                                    | passed                                                                                                                              |
| `validate:schema`                                                                                   | passed, 37 public tables                                                                                                            |
| `validate:openspec`                                                                                 | passed                                                                                                                              |
| `scan:personal-data`                                                                                | 0 findings                                                                                                                          |
| Node test suites (`test:contacts` through `test:data`, `test:coverage`, `test:infra`, `test:audit`) | every suite: fail 0, skipped 0; totals per suite 2, 17, 19, 62, 141, 3, 55, 8, 16, 46, 59, 166, 8, and 52 checks in `test:coverage` |
| `test:e2e` (Playwright, built and served Pagefind search included)                                  | 292 passed, 0 failed, 0 skipped                                                                                                     |

Warnings: 63 `router` warnings from the dev server, one per requested path that has no static path, for example `/this-page-does-not-exist/` and federal agency `reports/`, `civil-cases/` and `personnel/` topics that have no published row. Each comes from an e2e check that requests a page the database does not publish and asserts that it is absent. No other warning or hint.

CI: `gh pr checks 70` reports no checks for the branch.
