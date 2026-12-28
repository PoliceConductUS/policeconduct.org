## Why

Personnel pages show income-matching codes such as `matched` and `geocoder_no_match`. These codes do not tell visitors how a personnel member's arrests are spread across neighborhood income ranges.

## Aligned on 2026-12-27

This change has no design.md, so this note stands here. The proposal, tasks.md and the specs were rewritten to match what intake built (intake change `import-arrest-records`, design D1 and D4) and the owner's rulings. Owner standing rule, 2026-12-23: design or task text that contradicts the current architecture or recorded decisions is rewritten to match. No feature was added.

- Removed the Unknown row. Owner, 2026-12-26: "missing data is skipped and an annotation is added". A booking with no income band is in no `income_band` row of `site_arrest_breakdown`, and the site adds no row. The page shows the band rows the database has and the agency's annotations.
- Removed the No recorded date row and its annotation task. `arrest.arrest_date` is `not null`, so no booking is without a date, and under the same ruling no row stands for missing data. Owner decision Q38 (a separate No recorded date row) has nothing left to apply to.
- Removed every statement that the rows add up to the scope's arrest total. Owner, 2026-12-27, asked how booking 2601508 (one incident in beat 52, one in beat 23) is counted, and told the same rule applies to bookings whose incidents list two home addresses: "Once in each beat". A booking counts once in each income band any of its incidents has and once in the scope's total.
- Names now match the views: the dimension is `income_band`, its `bucket` is `household_income_band.id`, the count is `arrest_count`, and the labels are `household_income_band.label`. The other dimensions are named as the view names them (`year`, `month`, `iso_week`, `day_of_week`, `hour`, `source_district`, `arrest_beat`, `beat_status`, `residential_tract`, `charge_code`, `charge_level`).
- The six bands are stored (owner, 2026-12-25: "Keep today's bands"), so the band question is closed.
- "Intake work" and the tasks state what intake has built and what is still missing.
- What the removed rows leave undefined (the Total row, the Percentage denominator, two parts of Share of agency arrests) is listed under "Open Questions". Nothing was designed in its place.

## What Changes

- Replace the income-matching table with a table of arrests by estimated household income range: one row for each income band the database has for the agency assignment. The table has no row for arrests with no income band.
- Columns: Estimated household income, Count, and Share of agency arrests, with an info icon that explains Share of agency arrests. The Percentage column and the Total row wait on open questions 1 and 2.
- Share of agency arrests is the personnel member's share of the agency's arrests in that row, in the assignment's months. Intake supplies the agency count for each row; it is not built yet (see Intake work).
- Every count is a stored `arrest_count` from `site_arrest_breakdown`. The site never matches records, never counts arrests, never computes a missing-data row or a total, and never filters by month.
- Row labels (the income ranges) come from `household_income_band.label`, not site code.
- A booking with no income band is in no row (owner, 2026-12-26: "missing data is skipped and an annotation is added"). The page shows the agency's annotations as stored. No annotation for missing income data exists yet (intake open question 3).
- Stop showing the arrest-location matching table and the residential census tract table.
- No old field names are kept for compatibility.

## Intake work

These items belong to the intake change `import-arrest-records` (intake repo, `openspec/changes/import-arrest-records/`). That change replaces `arrest_profile` and `agency_arrest_profile` with arrest records and the views `site_arrest_coverage` and `site_arrest_breakdown` (owner decision, 2026-11-22: complete import of the arrest data; no new arrest foreign key column). The site reads only what that change lists in its website boundary (its design D7).

Built on the intake branch `owner-list-fixes` (intake PR #107, open, not merged on 2026-12-27) and loaded into the shared local database:

- `household_income_band`: six records with `label`, `lower_limit` and `upper_limit` (owner, 2026-12-25: "Keep today's bands"): Under $25,000; $25,000–$49,999; $50,000–$74,999; $75,000–$99,999; $100,000–$149,999; $150,000 or more. A tract is in a band when its estimate is at or above `lower_limit` and below `upper_limit`.
- `site_arrest_coverage`: one row per scope (an agency, or an agency plus one `agency_personnel` row) with `arrest_count`, `first_month` and `last_month`. An `agency_personnel` row counts the bookings linked to it with the role `arresting` only.
- `site_arrest_breakdown`: key `(agency_id, agency_personnel_id, dimension, bucket)`, with `arrest_count`. For the dimension `income_band` the `bucket` is `household_income_band.id`. An agency's rows count all of the agency's arrests, in every month. The view exists in the local database and is filled when `public.refresh_site_projections` next runs (the website build runs it).
- The Irving data: 41,211 arrests and 331 `agency_personnel` scopes.

How bookings are counted:

- A booking counts once in each income band any of its incidents has, and once in the scope's `arrest_count` (owner, 2026-12-27: "Once in each beat").
- A booking with no home tract, or with a tract that has no income estimate, is in no `income_band` row.
- So the band rows of a scope do not add up to its `arrest_count`. Irving agency today: 41,211 arrests; band rows sum to 29,159 for 29,158 bookings with a band; 12,029 bookings have no tract and 24 have a tract with no estimate.

Not there yet:

- Intake PR #107 is not merged to intake `main`. `arrest_profile` and `agency_arrest_profile` still exist; intake task 4.2 drops them.
- No annotation exists for bookings with no tract or with a tract that has no income estimate (intake `import-arrest-records` open question 3, not decided).
- The agency count for each personnel row, limited to the assignment's first to last month, which Share of agency arrests divides by. The view's agency rows count all of the agency's arrests, in every month (intake open question 3, not decided). The Share of agency arrests column waits for it.
- `data_annotation_message` does not exist (intake `supply-site-display-data` task 4.1 is open). This change does not depend on it: an annotation's message is stored on the annotation.

## Until intake ships

A separate code change removed the site-side matching (by source and months) from `src/lib/data/arrest-profiles.ts` and deleted `src/lib/data/arrest-income.js`. The site still reads `arrest_profile` and `agency_arrest_profile`. Personnel pages show no income table until intake PR #107 is merged and the website tasks are built.

## Open Questions

Each came from removing the Unknown and No recorded date rows, or from the counting rules. None is designed here; each needs an owner decision before its task is built. Figures are the Irving agency scope on 2026-12-27.

1. **Is there a Total row, and which number does it show?** The old Total row was Count = the scope's arrest total and Percentage 100.0%. Example: the six band rows sum to 29,159; `site_arrest_coverage.arrest_count` is 41,211; 29,158 bookings have a band. A Total of 41,211 under rows that sum to 29,159 does not add up, and the site may not compute 29,159 or 29,158 itself. Options:
   - No Total row.
   - A Total row with `arrest_count` (41,211) and a label that says it is all of the assignment's arrests, not the sum of the rows.
   - Intake adds the number of bookings with a band (29,158) to the database, and the Total row shows that.
2. **What does Percentage divide by?** The old Percentage was Count / the scope's arrest total, including Unknown. Example: "$50,000–$74,999" has 16,248 arrests. Divided by `arrest_count` (41,211) it is 39.4%, and the six rows sum to 70.8% with no row for the rest. Divided by bookings with a band (29,158) it is 55.7%, but the database does not hold that number. Options:
   - Divide by `arrest_count`; the column does not sum to 100%.
   - Intake adds the number of bookings with a band, and Percentage divides by it.
   - No Percentage column.
3. **Share of agency arrests: the explanation text and the Total row.** The column itself is not in question: it divides the assignment's count by the agency's count in the same band, limited to the assignment's first to last month, and intake supplies that agency count (not built; intake open question 3). Two parts are undefined:
   - The approved explanation says "For rows with a date, only agency arrests in the same months count." Every row now has a date, because no arrest is undated. Options: keep the sentence; or shorten it to "Only agency arrests in the same months count."
   - The old Total row's Share divided the scope's arrest total by "the agency's arrests in the recorded months plus all of its arrests with no recorded date". No arrest is undated, and the Total row is undecided (question 1). Options: no Share in a Total row; or, if a Total row is kept, intake supplies the agency's arrest count in the assignment's months.
4. **Does the arrest section name the source?** The capability `public-record-coverage` says the personnel page renders each profile's source. `site_arrest_coverage` has no source column. Options: drop the source from the section; or intake adds it to the view.

## Alternatives Considered

- Show the agency's own spread across ranges instead of the personnel member's share: not chosen. The owner kept the share and asked for a clearer name and an info icon ([owner decision Q39](../../../.egm-reviews/owner-decisions-round1.md)).
- A No recorded date row for undated arrests ([owner decision Q38](../../../.egm-reviews/owner-decisions-round1.md)): withdrawn. `arrest.arrest_date` is `not null` in what intake built, so no booking is without a date.
- An Unknown row for arrests with no income band: withdrawn. Owner, 2026-12-26: "missing data is skipped and an annotation is added".
- The site matches records, counts arrests and holds the range labels: not chosen. AGENTS.md "The Site Is A View Of The Database" forbids site-side relationship, category and count logic; intake supplies the rows.
- A foreign key from the personnel arrest profile to the agency arrest profile: not chosen. The owner dropped it on 2026-11-22 ("No new arrest FK column"); `import-arrest-records` replaces both profile tables with views over arrest records.
- Other range cut points: not chosen. Owner, 2026-12-25: "Keep today's bands". Intake owns the ranges, so changing them is an intake change and needs no site change.
- Show the Census margin of error: not chosen. Ranges use the point estimate. Intake stores the margin of error, so it can be added later.

## Risks and Limits

- Percentage, if it is kept (open question 2), and Share of agency arrests use different totals. Readers may compare them; the info icon says not to compare them, and the page note says they use different totals.
- Many arrests can be in no row when home addresses do not match a census tract or income estimate (Irving agency: 12,053 of 41,211). The table shows no row for them, and no annotation says so yet (intake open question 3).
- The band rows do not add up to the assignment's arrest total: a booking with incidents at two home addresses can be in two bands, and a booking with no band is in none.
- Only the Irving arrests source supplies income evidence today.
- A stored estimate of 250,000 means 250,000 or more. It falls in "$150,000 or more" either way, so ranges are not affected.
- The page does not name the Census survey period.
- One invalid row set fails the whole personnel load. This is the intended loud failure.
- The income table cannot ship until intake PR #107 is on intake `main`. Its Share of agency arrests column cannot be built until intake supplies the agency counts. Its Percentage column and Total row cannot be built until open questions 1 to 3 are decided.

## Impact

- Specs: `personnel-arrest-income` (new), `arrest-records` (modified), `public-record-coverage` (modified).
- Files (website): Create `src/lib/data/arrest-income.ts`, `tests/e2e/arrest-income.spec.ts`; Modify `src/lib/data/arrest-profiles.ts` (or the loader that replaces it in the website follow-up of `import-arrest-records`), `scripts/validate-schema-contract.mjs`, `src/components/PersonnelArrestProfiles.astro`, `src/lib/data/EGM.md`, `src/components/EGM.md`.
- Intake: the `income_band` rows and the band records, in `import-arrest-records` (built, not merged).
- This is descriptive data, not evidence of targeting or of anyone's personal income.

## Coordination with map-arrests-by-beat

Both changes modify the arrest-records requirement "Personnel profiles preserve current import count units". An OpenSpec MODIFIED delta replaces the whole requirement, so the change archived last wins. This change's delta includes the map-arrests-by-beat wording (`arrest_beat` rows as named count maps, capability `arrest-beat-maps`) and adds the income and hidden-table detail. Archive map-arrests-by-beat first, then this change, so `arrest-beat-maps` exists and this delta's fuller text is the final requirement. If this change is archived first, map-arrests-by-beat's delta must be updated to this text before it is archived.
