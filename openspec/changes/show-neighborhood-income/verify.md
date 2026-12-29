# Verification

- Two unit tests in `tests/e2e/arrest-income.spec.ts` covered range boundaries with month filtering and a matched arrest with no estimate. One render test checked headings, counts, percentages, Unknown, Total, and that no diagnostic table renders, and asserted no horizontal overflow at 1280px and 390px using component styles only. These tests were removed with `src/lib/data/arrest-income.js` by the separate site-decisions code change; new tests are scheduled in tasks.md.
- Astro type checking: zero errors, zero warnings, three existing hints (before the site-decisions code change).
- Scoped ESLint and git diff whitespace checks passed (before the site-decisions code change).
- OpenSpec, 2026-11-22, after the round 2 edits: `npx openspec validate show-neighborhood-income --strict` reports "Change 'show-neighborhood-income' is valid". Superseded by the 2026-12-28 run below.
- 2026-11-22: local agency_arrest_profile query returned zero rows. Actual personnel comparisons could not be verified against local imported data. No data reset or database mutation was performed. Superseded: the shared local database holds the Irving arrest records and the views since 2026-12-27 (see 2026-12-28 below).
- Full npm test (before the site-decisions code change): 217 non-browser tests passed. Browser suite: 85 passed, 35 failed, 1 skipped, 34 did not run. Failures include missing local arrest/agency/personnel fixtures; other failures have not been individually diagnosed. Full suite is not green.

## Website tasks checked on 2026-12-23

Branch `personnel-section-order` (policeconduct.org).

- Stored income rows: not in the local database on 2026-12-23 (they are there since 2026-12-27; see 2026-12-28 below). `select table_schema || '.' || table_name || '.' || column_name from information_schema.columns where table_schema = 'public' and (table_name ilike '%income%' or column_name ilike '%income%')` returned no rows; the only arrest tables are `arrest_profile` and `agency_arrest_profile`. The task "read the stored income rows" and every task that edits the income table or its note stay open.
- `src/components/PersonnelArrestProfiles.astro` renders no income table and no income-table note today, and "Agency Percentage" appears nowhere in `src`. The tasks for the `--` zero denominator, the "Share of agency arrests" header and info button, the Total-row sentences, the comparison-months line and the income wording all edit that table or note, so none was done. Since then the `--` task and the Total-row sentences were dropped (proposal.md "Settled by the main session on 2026-12-28", item 1; "Answered on 2026-12-27", items 1 and 3).
- Removed sentence: "Residential tracts describe home neighborhoods, not arrest locations or personal income." was still rendered and is removed. `tests/e2e/personnel-arrest-profiles.spec.ts` "personnel page displays every recorded arrest row and share" asserts that the section keeps the beats sentence and has no "Residential tracts" text.
- `src/lib/data/EGM.md`: `grep -n "Expected one agency comparison\|Income counts do not cover" src/lib/data/EGM.md` finds nothing. The file was already corrected; nothing changed for this task.
- `mise exec -- npm run validate` on `84c7218a72e2dfb0fc25b672798f1b79351e59cb` exited 0 (2026-12-23); `tests/e2e/personnel-arrest-profiles.spec.ts` passed all of its tests. The task then named "After the data restore, run the full `npm run validate`" is **Full validate** today; it stays open, because **Real data check** has not happened.

## Documents checked on 2026-12-28

Branch `personnel-section-order` (policeconduct.org), after the EGM review of this change, pass 1 (5 blocking findings, 17 nits). Documents only; no source file changed and no task was built. Read-only queries on the shared local database at 127.0.0.1:54322.

- `household_income_band`: six rows, columns `id`, `label`, `lower_limit` (not null) and `upper_limit` (nullable). Labels in `lower_limit` order: "Under $25,000", "$25,000–$49,999", "$50,000–$74,999", "$75,000–$99,999", "$100,000–$149,999", "$150,000 or more"; `upper_limit` is null on the last.
- `census_tract_household_income`: 2,755 rows, 2,748 with an `estimate`; every row has `vintage` `ACS2024_Current`. Intake acquires the estimate from ACS table B19013 (median household income). The table stores no name for the measure.
- `site_arrest_breakdown` is filled: 1,394 `income_band` rows; 327 of the 331 Irving `agency_personnel` scopes have `income_band` rows, and 4 scopes have arrests and none (each has 1 arrest). `site_arrest_coverage` has 332 Irving rows.
- The view's `income_band` rows come from `arrest_incident.residential_tract_geoid` joined to `census_tract_household_income.tract_geoid` (intake migration `20261228010000_arrest_charge_literal_breakdown.sql`, which replaces the view of `20261227010000_site_arrest_breakdown.sql`), so the income is that of the tract of the recorded home address (`arrest_incident.arrestee_home_address`, the workbook's `Booking_Address`).
- `src/components/PersonnelArrestProfiles.astro` still renders no income table and no note; each count table is `<details>` + `<summary>` + `<table class="table" data-breakdown={key}>` + `<caption>` (lines 104-111). "Agency Percentage", "Recorded arrests linked to this agency assignment, as a share" and "For rows with a date" are in no file of `src` or `tests`.
- `src/lib/data/data-annotations.ts` reads the annotation link from `site_annotation.record_url` (lines 17-20).
- Left as it is, because moving it is a design choice: the requirement "Personnel arrest section wording" is in this change's `arrest-records` delta and is built by map-arrests-by-beat task 3.11 (tasks.md **Delta coordination**).
- Left as they are: the scenario titles "Income matching status is shown" and "A count map has other Unknown groups" in this change's `arrest-records` delta. `openspec validate` fails a MODIFIED requirement that omits a scenario title the current spec has, so the titles stay and only the scenario bodies say what is shown.
- OpenSpec: `npm run validate:openspec` passes with no warning after these edits.
