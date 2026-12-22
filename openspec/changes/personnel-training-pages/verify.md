# Verification: personnel-training-pages

Run on 2026-12-22 (UTC) against the shared local database at `127.0.0.1:54322`, after `data reset --no-acquire` and intake migration `20261222000000_site_topic_page_course_count.sql` (intake branch `publish-training-topic`).

## Data

- `site_topic_page`: 20,778 rows. 10,767 `training` rows hold 1,801,442 courses; 9,369 of them hold more than 50 courses, so they get later pages.
- `page_path`: 10,767 `/personnel/{slug}/training/` rows, all `published`.
- `refresh_site_projections` refreshed `site_topic_page` in 0.41 s. Before `20261222000000` that refresh ran for more than 12 minutes.

## `npm run validate`

- Format, lint, `astro check` (0 errors, 0 warnings, 0 hints), shell, schema contract (37 tables), OpenSpec, personal-data scan: passed.
- Node test suites: 0 failed, 0 skipped.
- e2e: 291 of 292 passed. `civil-cases.spec.ts` "renders complaint summaries with a compact source link" timed out after 5 s on one long case page. The page snapshot taken at the failure shows the summary region present.
- Rerun of that test and of "report incident date matches the UTC date in its canonical route", with `DATABASE_URL` set: 2 passed.
