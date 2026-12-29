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
- The scenario titles of this change's `arrest-records` delta are the titles of the current spec, because `openspec validate` fails a MODIFIED requirement that omits a scenario title the current spec has; only the scenario bodies say what is shown. On 2026-12-28 map-arrests-by-beat task 3.6 restored `openspec/specs/arrest-records/spec.md` to its archived text, so four titles here were renamed to match it, with no change to a scenario body: "Income matching status", "Internal geography tables", "Arrest beat codes" and "Other Unknown groups" (before: "Income matching status is shown", "Internal matching data is present", "Arrest beat codes are present" and "A count map has other Unknown groups").
- OpenSpec: `npm run validate:openspec` passes with no warning after these edits.

## Share column dropped and intake merge recorded on 2026-12-28

Branch `personnel-section-order` (policeconduct.org). Documents only; no source file changed and no task of this change was built. This change is not approved for building.

- Owner, 2026-12-28, on a card: "Drop it (Recommended)"; in a message: "drop it, not sure what it is". The Share of agency arrests column is removed from proposal.md, tasks.md and `specs/personnel-arrest-income/spec.md`: the requirement "Share of agency arrests column" and its five scenarios, the info button and popover, the Share sentences of the note, and the tasks **Share column**, **Different totals** and **Comparison months**. The table has three columns: Estimated household income, Count and Percentage. The earlier answers that concern only the column are kept and marked superseded (proposal.md "Share column dropped on 2026-12-28").
- Intake PR #107 merged into intake `main` on 2026-12-28 (squash commit 4f9ae605). **Intake rows** is done. The intake branch folder `owner-list-fixes` no longer exists; the text that named it now names intake `main`. `public.arrest_profile` and `public.agency_arrest_profile` still exist in the shared local database (intake task 4.2 of `import-arrest-records` is open).
- The two nits of EGM review pass 4 are fixed: "Open Questions" points at the `Booking_Address` question in Risks and Limits, and the `Booking_Address` line cites intake `main`, where design D1 of `import-arrest-records` puts the column on `arrest_incident` since the merge (the review's fix named the branch, which is gone).
- OpenSpec: `npm run validate:openspec` passes with no warning after these edits.

## Source line built on 2026-12-28

Built in commit 11a3fa11 with map-arrests-by-beat tasks 3.1, 3.2 and 3.11, as that approved change's design states ("3.2, 3.11 and the Source line task are built in one commit"). No other task of this change was built; this change is not approved for building.

- `src/components/PersonnelArrestProfiles.astro` shows `<p>Source: {profile.coverage.source}</p>`; the loader fills `coverage.source` from `site_arrest_coverage.source_namespace`. " · Updated", the date and the `formatShortDate` import are gone, and the record has no `updatedAt`.
- Test written first and seen to fail, in `tests/e2e/personnel-arrest-profiles.spec.ts`: "arrest section names its stored source with no date, months as month and year" (a fixture whose source is `example/arrests` renders a `<p>` whose whole text is "Source: example/arrests", and the section has no "Updated"). The real-page test "personnel page displays every recorded arrest row and share" expects "Source: " with the scope's stored `source_namespace` and no "Updated".
- Real data: the officer pages checked for map-arrests-by-beat section 4 show "Source: gov/irvingtx/arrests" (its verify.md).
