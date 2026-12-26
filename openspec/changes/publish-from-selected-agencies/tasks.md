Prerequisite for tasks 3 to 13: the local database at `127.0.0.1:54322` as intake plan Task 16 Step 2 leaves it (intake branch `site-data-from-intake` with intake's `publish-from-selected-agencies` change applied, the four `StateFilingPeriod` rows entered, then the gated reset). Task 8 needs nothing more from intake: area kind and plural stay in `src/lib/data/administrative-area-kind.ts` (`design.md` "Readers"). This change runs no reset. Tasks 1 and 2 need no database. Each item is the plan task with the same number.

## 1. Redirect check reads the page list

- [x] 1.1 `scripts/verify-redirect-coverage.mjs` reads `.release/page-path.json`; a missing or malformed file fails; a removed URL passes when its row (after dropping a trailing `page/N/` or `watch/{videoId}/`) is `aged_out`, or when it was a `page/N/` page of a built list; every failure is printed. Tests in `scripts/verify-redirect-coverage.test.mjs`.

## 2. Build fails when another refresh ran

- [x] 2.1 New `scripts/verify-refresh-unchanged.mjs` exits non-zero when `site_refresh.refreshed_at` differs from `.release/refreshed-at`, with its own test; `scripts/build-release.mjs` removes `.release/refreshed-at` and `.release/page-path.json` at start and runs it after `scripts/write-release-news.mjs`; `scripts/deploy-release-guard.test.mjs` stubs it in the successful-builds and Sentry tests and proves a failing check fails the build.

## 3. Refresh caller

- [x] 3.1 `scripts/refresh-build-projections.mjs` runs only `refresh_site_projections($1)` with `SITE_AS_OF` or the UTC date, and writes the two `.release` files when `RELEASE_ID` is set; it reads and writes no dropped table. Test in `scripts/refresh-build-projections.test.mjs`.

## 4. Schema contract, held counts and AGENTS.md

- [x] 4.1 `scripts/validate-schema-contract.mjs` reads columns from `pg_attribute`, maps `attnotnull` to `is_nullable`, and drops the three tables' contracts; `src/lib/coverage/held-counts.js` counts `published` `page_path` rows with `page_type = 'agency'` and loses `OPTIONAL.PAGE_PAYLOAD` and its fixture; `AGENTS.md` loses the build-projection exception and `build_page_payload.path`.

## 5. Redirect map targets published pages

- [x] 5.1 `scripts/generate-redirect-map.mjs`'s agency, civil-case and report queries inner-join `published` `page_path` rows; fixed redirects unchanged. Update `scripts/generate-redirect-map.test.mjs` and its fake `db.js`.

## 6. Annotations

- [x] 6.1 `src/lib/data/data-annotations.ts` reads `site_annotation` and `page_path`; delete `currentAssignmentSql` (`src/lib/data/annotation-access.js`) and `NO_PERSONNEL` there, with their tests; update `tests/e2e/data-annotations.spec.ts`.

## 7. Agency and federal pages

- [x] 7.1 `src/lib/data/agencies.ts`, `agency-detail.ts` and `federal-agencies.ts` read PR #99's agency and federal views and `page_path`; delete the `current_personnel_count > 0` filters. Rewrite `tests/e2e/civic-record-coverage.spec.ts` (line-68 test to SQL set equality with `selected_agency`, plus one 200 and one 404) and `tests/e2e/federal-parent-links.spec.ts`.
- [x] 7.2 `src/pages/federal/[slug]/personnel/`, `reports/` and `civil-cases/` are built only for `published` federal agency `topic` rows in `page_path`, each render reloads its row by its exact path, and `buildFederalAgencyDetailIndexModel` links those cards only to published rows; `loadFederalAgencySummaryRows` reads `site_federal_agency_page.personnel_count`. Tests in `scripts/agency-unreached-rows.test.mjs` and `tests/e2e/internal-links.spec.ts`.

## 8. Locations, topics, home and sitemap

- [x] 8.1 `src/lib/data/build-payloads.ts` reads the location views (`site_location_page`, `site_topic_page`, `site_report_archive_page`, `site_report_archive_report`, `site_state_map`) and takes area kind and plural from `src/lib/data/administrative-area-kind.ts`, which reads the Census name in `location_path.display_name` (`design.md` "Readers"; the database has no `administrative_area_kind`); `civic-topic-records.ts` reads `site_civil_case_scope` by `scope_path`; `src/lib/sitemap-lastmod.js` reads `published` `page_path` rows; `src/lib/data/coverage.ts` paths read `page_path` and its placements join `reached_record`. Update `tests/e2e/civic-index.spec.ts` and `site-public-counts.spec.ts`.

## 9. Personnel pages

- [x] 9.1 `src/lib/data/personnel.ts`, `src/pages/personnel/[slug]/index.astro` and `[topic]/index.astro` read PR #99's personnel views and `page_path`; delete `NO_PERSONNEL` from them and from `src/components/CoverageLinks.astro`. Update `tests/e2e/employment-status.spec.ts` and `personnel-arrest-profiles.spec.ts`.

## 10. Reports and civil cases

- [x] 10.1 `src/lib/report-detail.ts`, `src/lib/data/civil-litigation-detail.ts`, `loadCivilCaseList` and `src/pages/civil-cases/[slug]/index.astro` read PR #99's report and case views and `page_path`; the report summary loses its single-agency fields. `scripts/verify-report-titles.mjs` and its `verify:report-titles` script are deleted (PR #58): the script compared the title copied into `build_page_payload` with `reviews.title`, and the report page now reads `reviews.title` itself, so no copy is left to compare. Update `scripts/report-detail.test.mjs`, `tests/e2e/report-pages.spec.ts` and `civil-cases.spec.ts`.

## 11. Licensing authorities, then every loader e2e spec

- [x] 11.1 `loadStateAuthorityLink`, `loadStateAuthorityPaths` and `loadAuthorityRecords` read `page_path`; people in `src/components/LicensingAuthorityRecords.astro` link only when published. Then every loader e2e spec from tasks 6 to 11 passes.

## 12. Documents and in-flight changes

- [x] 12.1 Rewrite the EGM.md lines on `build_page_payload`, `currentAssignmentSql`, `NO_PERSONNEL` and today's refresh; delete the dropped-table lines in the two `docs/` files; rewrite `atomic-sha-deploys`, `agency-staff-other-job-cases` (with its other-jobs test), `fix-licensing-authority-annotations`, `paginate-long-lists`, `unify-header-search` and `map-arrests-by-beat` to this design. `npm run validate:openspec` passes.

## 13. First deploy and final validation

- [x] 13.1 Delete the 139 `route-absences.json` entries whose reason begins "The agency has no current personnel assignment"; `SITE_AS_OF=2026-12-03 npm run build`; `npm run validate:redirects`; add one entry per failing URL with the reason "Not reached from a selected agency (publish-from-selected-agencies)."; rerun `npm run validate:redirects` until it passes; commit; `npm run validate` passes on the final head.
