## Why

Personnel pages show income-matching codes such as `matched` and `geocoder_no_match`. These codes do not tell visitors how a personnel member's arrests are spread across neighborhood income ranges.

## Aligned on 2026-12-27

This change has no design.md, so this note stands here. The proposal, tasks.md and the specs were rewritten to match what intake built (intake change `import-arrest-records`, design D1 and D4) and the owner's rulings. Owner standing rule, 2026-12-23: design or task text that contradicts the current architecture or recorded decisions is rewritten to match. No feature was added.

- Removed the Unknown row. Owner, 2026-12-26: "missing data is skipped and an annotation is added". A booking with no income band is in no `income_band` row of `site_arrest_breakdown`, and the site adds no row. The page shows the band rows the database has and the agency's annotations.
- Removed the No recorded date row and its annotation task. `arrest.arrest_date` is `not null`, so no booking is without a date, and under the same ruling no row stands for missing data. Owner decision Q38 (a separate No recorded date row) has nothing left to apply to.
- Removed every statement that the rows add up to the scope's arrest total. Owner, 2026-12-27, asked how booking 2601508 (one incident in beat 52, one in beat 23) is counted, and told the same rule applies to bookings whose incidents list two home addresses: "Once in each beat". A booking counts once in each income band any of its incidents has and once in the scope's total.
- Names now match the views: the dimension is `income_band`, its `bucket` is `household_income_band.id`, the count is `arrest_count`, and the labels are `household_income_band.label`. The other dimensions are named as the view names them (`year`, `month`, `iso_week`, `day_of_week`, `hour`, `source_district`, `arrest_beat`, `beat_status`, `residential_tract`, `charge_code`, `charge_level`, `charge_literal`).
- The six bands are stored (owner, 2026-12-25: "Keep today's bands"), so the band question is closed.
- "Intake work" and the tasks state what intake has built and what is still missing.
- What the removed rows left undefined (the Total row, the Percentage denominator, two parts of Share of agency arrests, the source) was asked of the owner on 2026-12-27 and 2026-12-28. The answers are under "Answered on 2026-12-27" and "Answered on 2026-12-28".

## What Changes

- Replace the income-matching table with a table of arrests by estimated household income range: one row for each income band the database has for the agency assignment. The table has no row for arrests with no income band.
- Columns as shipped: Estimated household income, Count and Percentage. A fourth column, Share of agency arrests, with an info icon that explains it, is added once intake supplies the agency count for each band in the assignment's months (see Intake work). The table's caption is "Estimated household income". The table shows the stored band rows and their counts only; it has no Total row (owner, 2026-12-27: "No Total row").
- Percentage is the row's count divided by the scope's `site_arrest_coverage.arrest_count` (owner, 2026-12-27: "Percent of all arrests"). Both numbers are stored; the site divides and formats them, as it does for Share of agency arrests. Irving agency scope: "$50,000–$74,999" has 16,248 of 41,211 arrests, 39.4%, and the six rows add up to 70.8%.
- A note under the table says what the income is: the typical (median) household income of the neighborhood where the arrested person lived, based on the home address in the arrest record. It is not the person's own income, and it does not show where the arrest happened ("Text a visitor sees", "Income table note").
- Under the table and its note the page says how many of the assignment's arrests have no neighborhood income: "No neighborhood income is recorded for N of this officer's arrests." N is the scope's stored `site_arrest_coverage.arrest_without_income_band_count`; the sentence shows only when the count is above zero. An assignment that has arrests and no `income_band` rows has no income table, and its arrest section shows the sentence alone (owner, 2026-12-28: "Show the sentence alone").
- The arrest section names its source, as the other sections do (owner, 2026-12-27: "Yes, intake adds the source"). The line reads `Source: {source_namespace}`, shown as stored, with no date (owner, 2026-12-28: "Source only"); for Irving, "Source: gov/irvingtx/arrests". The column `site_arrest_coverage.source_namespace` is built on intake `owner-list-fixes` (intake PR #107, commit cb13afce, not merged). The page shows the stored text as it is (`gov/irvingtx/arrests`); a reader-facing source name is not stored and was not asked for.
- Share of agency arrests is the personnel member's share of the agency's arrests in that row, in the assignment's months. Its explanation opens "Arrests where this officer was the arresting officer, as a share of the agency's arrests in the same row." (owner, 2026-12-28: "Say arresting officer"). Intake supplies the agency count for each row; it is not built yet (see Intake work).
- Every count is a stored `arrest_count` from `site_arrest_breakdown`. The site never matches records, never counts arrests, never computes a missing-data row or a total, and never filters by month.
- Row labels (the income ranges) come from `household_income_band.label`, not site code.
- A booking with no income band is in no row (owner, 2026-12-26: "missing data is skipped and an annotation is added"). The agency page shows the agency's annotations as stored. Intake records one for arrests with no neighborhood income, code `arrest_without_neighborhood_income`. Irving's message as stored: "No neighborhood income is recorded for 12053 of this agency's arrests."
- Stop showing the arrest-location matching table and the residential census tract table.
- No old field names are kept for compatibility.

## Intake work

These items belong to the intake change `import-arrest-records` (intake repo, `openspec/changes/import-arrest-records/`). That change replaces `arrest_profile` and `agency_arrest_profile` with arrest records and the views `site_arrest_coverage` and `site_arrest_breakdown` (owner decision, 2026-11-22: complete import of the arrest data; no new arrest foreign key column). The site reads only what that change lists in its website boundary (its design D7).

Built on the intake branch `owner-list-fixes` (intake PR #107, open, not merged on 2026-12-27) and loaded into the shared local database:

- `household_income_band`: six records with `label`, `lower_limit` and `upper_limit` (owner, 2026-12-25: "Keep today's bands"): Under $25,000; $25,000–$49,999; $50,000–$74,999; $75,000–$99,999; $100,000–$149,999; $150,000 or more. A tract is in a band when its estimate is at or above `lower_limit` and below `upper_limit`.
- `site_arrest_coverage`: one row per scope (an agency, or an agency plus one `agency_personnel` row) with `arrest_count`, `first_month` and `last_month`. An `agency_personnel` row counts the bookings linked to it with the role `arresting` only.
- `site_arrest_breakdown`: key `(agency_id, agency_personnel_id, dimension, bucket)`, with `arrest_count`. For the dimension `income_band` the `bucket` is `household_income_band.id`. An agency's rows count all of the agency's arrests, in every month. The view exists in the local database and is filled when `public.refresh_site_projections` next runs (the website build runs it).
- The Irving data: 41,211 arrests and 331 `agency_personnel` scopes.
- Added 2026-12-28: `site_arrest_coverage.arrest_without_income_band_count` (integer, every scope): the scope's bookings none of whose incidents has a tract with an income estimate in a band. Irving agency scope: 12,053; the `agency_personnel` scope with 640 arrests: 138. The column is in the view in the shared local database.
- Added 2026-12-28: one annotation on the agency, code `arrest_without_neighborhood_income`, with that count. Message as stored for Irving: "No neighborhood income is recorded for 12053 of this agency's arrests." (12,029 bookings with no tract and 24 with a tract that has no income estimate). It is loaded in the shared local database.
- Added 2026-12-28: `site_arrest_coverage.source_namespace` (text, every scope): the one source namespace of the scope's bookings (owner, 2026-12-27: "Yes, intake adds the source"; intake commit cb13afce). For every Irving scope it is `gov/irvingtx/arrests`: the view's query, run read-only on the shared local database on 2026-12-28, gives that text in each of the 332 Irving scopes (the agency and 331 `agency_personnel` rows). The refresh fails loudly when a scope's arrests have more than one source namespace. The column is in the view in the shared local database.

How bookings are counted:

- A booking counts once in each income band any of its incidents has, and once in the scope's `arrest_count` (owner, 2026-12-27: "Once in each beat").
- A booking with no home tract, or with a tract that has no income estimate, is in no `income_band` row.
- So the band rows of a scope do not add up to its `arrest_count`. Irving agency today: 41,211 arrests; band rows sum to 29,159 for 29,158 bookings with a band; 12,029 bookings have no tract and 24 have a tract with no estimate.

Not there yet:

- Intake PR #107 is not merged to intake `main`. `arrest_profile` and `agency_arrest_profile` still exist; intake task 4.2 drops them.
- The agency count for each personnel row, limited to the assignment's first to last month, which Share of agency arrests divides by. The view's agency rows count all of the agency's arrests, in every month (intake open question 3, not decided). The Share of agency arrests column waits for it.
- `data_annotation_message` does not exist (intake `supply-site-display-data` task 4.1 is open). This change does not depend on it: an annotation's message is stored on the annotation.

## Until intake ships

A separate code change removed the site-side matching (by source and months) from `src/lib/data/arrest-profiles.ts` and deleted `src/lib/data/arrest-income.js`. The site still reads `arrest_profile` and `agency_arrest_profile`. Personnel pages show no income table until intake PR #107 is merged and the website tasks are built.

## Answered on 2026-12-27

The owner answered each question on its own card. Figures are the Irving agency scope on 2026-12-27.

1. Asked: "Income table on an agency or officer page: should it have a Total row? For Irving the six income rows add up to 29,159 (one booking counts in two bands), 29,158 bookings have a neighborhood income, and the agency has 41,211 arrests in all. For the beat list you chose no total line." Owner, 2026-12-27: "No Total row". The table shows the stored band rows and their counts only.
2. Asked: "Income table: the design has a Percentage column. Example row for Irving: '$50,000–$74,999' has 16,248 arrests. Out of all 41,211 arrests that is 39.4%, and the six rows then add up to 70.8% because 12,053 arrests have no neighborhood income. What should the Percentage column show?" Owner, 2026-12-27: "Percent of all arrests". The chosen option read: "16,248 of 41,211 = 39.4%. Uses a number already in the database. The column adds up to 70.8% for Irving, and the page says how many arrests have no neighborhood income." Percentage is the row's count divided by the scope's `site_arrest_coverage.arrest_count`. The page says how many of the scope's arrests have no neighborhood income, from a per-scope count that intake adds to `site_arrest_coverage`.
3. Share of agency arrests: the explanation text and the Total row. Not an owner quote: the main session settled both parts from the owner's answers 1 and 2 on 2026-12-27.
   - With no Total row, the Total row's Share has nothing to apply to.
   - The explanation sentence "For rows with a date, only agency arrests in the same months count." becomes "Only agency arrests in the same months count.", because every arrest has a date.
   - The Share of agency arrests column stays as specified. It still waits on intake supplying the agency's count for each band in the assignment's months (not built).
4. Asked: "Arrest section on an officer's page: the site's rules say each section of this kind names its source (for Irving arrests, the Irving Police Department arrest records). The new arrest view in the database does not carry the source, so the page cannot show it without a change. Should the arrest section name its source?" Owner, 2026-12-27: "Yes, intake adds the source". Intake adds the source to the arrest view, and the arrest section names it as the other sections do.

## Answered on 2026-12-28

1. Asked: "An officer has arrests but none of them has a beat (11 of 331 Irving officers; the largest has 6 arrests). There is no beat map to draw. What should the officer's page show in that case? The same answer would apply to an officer whose arrests have no neighborhood income." Owner, 2026-12-28: "Show the sentence alone". An assignment with arrests and no `income_band` rows has no income table, and its arrest section shows "No neighborhood income is recorded for N of this officer's arrests." alone. N is the scope's stored `site_arrest_coverage.arrest_without_income_band_count`.
2. Asked: "The line under an officer's arrest section reads today: 'Source: {source} · Updated {date}'. You said intake adds the source to the arrest view. The view has no updated date either. Should the line keep the date?" Owner, 2026-12-28: "Source only". The line reads "Source: …" with no date: `Source: {source_namespace}`, shown as stored.
3. Asked: "Income table, the explanation of the 'Share of agency arrests' column. Its first sentence today reads: 'Recorded arrests linked to this agency assignment, as a share of the agency's arrests in the same row.' For the beat map caption you chose to say arresting officer. Should this sentence say it too?" Owner, 2026-12-28: "Say arresting officer". The explanation's first sentence is "Arrests where this officer was the arresting officer, as a share of the agency's arrests in the same row."
4. Asked: "Inside one officer's arrest section there will be: the count tables (by year, month, weekday, charge), the neighborhood income table with its sentence ('No neighborhood income is recorded for 138 of this officer's arrests.'), and the beat map with its sentence ('No police beat is recorded for 165 of this officer's arrests.'). In what order?" Owner, 2026-12-28: "Tables, income, then map". The income table and its sentence come after the count tables and before the beat map and its sentence.
5. Asked: "One officer page would show months two ways. The beat map says 'January 2020 to April 2026'. The arrest section above it says '2020-01 to 2026-04'. Which form should the arrest pages use?" Owner, 2026-12-28: "January 2020 everywhere". The income table's note is on the same page, so the comparison months it names read as month and year (**Comparison months**).
6. The charge tables. Owner, 2026-12-28: "keep it as text (as it was before) and standardization will happen later". The three tables of charges by offense keep the charge text as stored, read from the `charge_literal` rows of `site_arrest_breakdown`; this change's delta of "Personnel profiles preserve current import count units" names that dimension. The record is in map-arrests-by-beat design.md, "Answered on 2026-12-28" and "Charge tables".
7. Irving's `District` column is filled on 6,867 of 41,211 arrests and has 331 values, of which 26 match a police beat code; the file does not say what it means. Asked: "Want me to take the district table off the officer's arrest section until Irving answers, and remove the 'No district is recorded' annotation I just added?" Owner, 2026-12-28: "yes, remove the district table and the annotation". The district table is removed from the personnel arrest section until Irving PD says what `District` means, and intake removed the `arrest_without_district` annotation. The site reads no `source_district` rows; this change's delta of "Personnel profiles preserve current import count units" no longer names that dimension. The record is in map-arrests-by-beat design.md, "Answered on 2026-12-28", item 11.
8. The income-table note. The owner was shown the EGM review's fix (pass 2) for the sentence "…and it is not where the arrest took place." and the five-sentence note. Owner, 2026-12-28: "1 yes and you can probably make it shorter and simpller if you try". The note is now three sentences ("Text a visitor sees", "Income table note", item 1). The sentence about an arrest counting once in each income range is removed from the note: it stays a counting rule ("How bookings are counted"), and with no Total row the page does not need it.

## Settled by the main session on 2026-12-28

Not owner quotes. Both came from the EGM review of this change, pass 1.

1. The `--` rule for a zero agency count is dropped as unreachable, with its scenario, its note sentence and the **Zero denominator** task. An officer's arrests in a band are part of the agency's count for that band in the same months, so the agency count is never zero where the officer has a row.
2. Whose neighborhood the income describes is a question of fact, answered from what intake stores, so nothing is asked of the owner. A row's band comes from `census_tract_household_income.estimate` of `arrest_incident.residential_tract_geoid`: the census tract of `arrest_incident.arrestee_home_address`, which is the Irving workbook's `Booking_Address` as the source wrote it (intake `import-arrest-records` design D1). The estimate is the Census ACS median household income (table B19013; every stored row has `vintage` `ACS2024_Current`). So the income is that of the neighborhood of the arrested person's recorded home address. It is not the arrested person's own income, and it does not show where the arrest happened; the income-table note says both. A booking whose incidents have home tracts in two bands counts once in each ("How bookings are counted"); the note does not say so ("Answered on 2026-12-28", item 8).

## Text a visitor sees

For the owner to read.

| Where                                                          | Text                                                                                                      | From                                                                                                                                                                                              |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agency page, arrests with no neighborhood income               | No neighborhood income is recorded for 12053 of this agency's arrests.                                    | Stored annotation message, shown as stored                                                                                                                                                        |
| Personnel page, under the income table                         | No neighborhood income is recorded for N of this officer's arrests.                                       | Page copy; N is the stored `site_arrest_coverage.arrest_without_income_band_count`                                                                                                                |
| Personnel arrest section of an assignment with no income table | No neighborhood income is recorded for N of this officer's arrests.                                       | The same page copy and stored count, shown alone (owner, 2026-12-28: "Show the sentence alone")                                                                                                   |
| Personnel arrest section, source line, old                     | Source: {source} · Updated {date}                                                                         | Replaced                                                                                                                                                                                          |
| Personnel arrest section, source line, new                     | Source: gov/irvingtx/arrests                                                                              | "Source: " is page copy; the rest is the stored `site_arrest_coverage.source_namespace`, shown as stored (owner, 2026-12-28: "Source only")                                                       |
| Share of agency arrests explanation, first sentence, old       | Recorded arrests linked to this agency assignment, as a share of the agency's arrests in the same row.    | Replaced                                                                                                                                                                                          |
| Share of agency arrests explanation, first sentence, new       | Arrests where this officer was the arresting officer, as a share of the agency's arrests in the same row. | Page copy (owner, 2026-12-28: "Say arresting officer")                                                                                                                                            |
| Share of agency arrests explanation, old sentence              | For rows with a date, only agency arrests in the same months count.                                       | Replaced                                                                                                                                                                                          |
| Share of agency arrests explanation, new sentence              | Only agency arrests in the same months count.                                                             | Page copy                                                                                                                                                                                         |
| Income table note, comparison months                           | the same recorded months (January 2024 to January 2024).                                                  | Page copy; the months are the stored `site_arrest_coverage.first_month` and `last_month`, formatted (owner, 2026-12-28: "January 2020 everywhere"). Built with the Share of agency arrests column |

Income table (**Income table**; the structure is in tasks.md):

- Summary line of the table's `<details>`: "Estimated household income (N groups)", where N is the number of rows. The same form as the count tables.
- Caption: "Estimated household income".
- Column headers as shipped: "Estimated household income", "Count", "Percentage". Row labels are the stored `household_income_band.label`.

Income table note (a `<p>` after the table, inside the table's `<details>`; the no-income sentence comes after the `<details>`):

1. Ships with **Income table** (three sentences, page copy; owner, 2026-12-28: "1 yes and you can probably make it shorter and simpller if you try"): "Income here is the typical (median) household income of the neighborhood where the arrested person lived, based on the home address in the arrest record. It is not the person's own income. It does not show where the arrest happened."
2. Waits on the Share of agency arrests column, added at the end of the note (**Comparison months**, **Different totals**): "Share of agency arrests is this officer's arrests in a row as a share of the agency's arrests in that row, in the same recorded months (January 2024 to January 2024). Percentage and Share of agency arrests divide by different totals." The months are the stored `first_month` and `last_month`, formatted.

Share of agency arrests column (**Share column**; waits on intake):

- Column header: "Share of agency arrests". Info button: the letter "i", with the accessible name "About Share of agency arrests".
- Explanation the button opens: "Arrests where this officer was the arresting officer, as a share of the agency's arrests in the same row. Only agency arrests in the same months count. This uses a different total than Percentage, so do not compare the two columns."

Other text:

- The personnel sentence shows only when the stored count is above zero. The number is shown the way the page shows its other counts (`toLocaleString("en-US")`). The site does not compute it.
- Percentage is shown with one decimal place, like Share of agency arrests (for example 39.4%).
- The source line shows the stored text as it is (`gov/irvingtx/arrests`). A reader-facing source name is not stored and was not asked for.
- Order inside an assignment's arrest section: the count tables, then the income table with its note and its sentence, then the beat map and its sentence (owner, 2026-12-28: "Tables, income, then map").
- The rest of the arrest section's text (the introduction, the months, the charge tables) is in map-arrests-by-beat design.md, "Text a visitor sees".

## What waits on what

Task names are the bold names in tasks.md.

- Fully specified, and buildable once intake PR #107 is on intake `main` (**Intake rows**) and map-arrests-by-beat tasks 3.1, 3.2 and 3.11 are committed: **Income table** (the rows, Count, Percentage, the caption, the note, no Total row), **No-income sentence** (under the table or alone; `site_arrest_coverage.arrest_without_income_band_count` is built on that branch), **Income wording** and **EGM notes**. The agency annotation needs no website work; the agency page shows annotations as stored, and **Real data check** reads it on the Irving agency page.
- Waiting on the agency's count for each band in the assignment's months, which intake has not built (intake `import-arrest-records` open question 3): **Share column**, **Different totals** and **Comparison months**.
- Waiting with the commit of map-arrests-by-beat tasks 3.1, 3.2 and 3.11: **Source line** (`site_arrest_coverage.source_namespace` is built on that branch; **Intake additions** is done). That commit waits only on intake PR #107 reaching intake `main`.
- Waiting on the owner: nothing. The two items the EGM review of pass 1 listed for the owner are settled ("Settled by the main session on 2026-12-28"). The popover ID of **Share column** uses `profile.id`, which is the scope's `agency_personnel_id` (map-arrests-by-beat design.md "Settled by the main session on 2026-12-28", item 2). The order of the income table and the beat map is decided ("Answered on 2026-12-28", item 4), so neither change waits on the other for it.
- **Real data check**, **Delta coordination** and **Full validate** wait on the fully specified tasks and **Source line**, not on the Share column tasks (**Share column**, **Different totals**, **Comparison months**).

## Open Questions

None in this change. Every question is answered ("Answered on 2026-12-27", "Answered on 2026-12-28", "Settled by the main session on 2026-12-28"), and map-arrests-by-beat has none open either (its design.md "Open questions"). Intake's open question 3 (agency counts limited to an assignment's months) is open in intake, not here; the Share of agency arrests column waits on it ("Not there yet").

## Alternatives Considered

- Show the agency's own spread across ranges instead of the personnel member's share: not chosen. The owner kept the share and asked for a clearer name and an info icon (owner decision Q39, EGM review round 1).
- A No recorded date row for undated arrests (owner decision Q38, EGM review round 1): withdrawn. `arrest.arrest_date` is `not null` in what intake built, so no booking is without a date.
- An Unknown row for arrests with no income band: withdrawn. Owner, 2026-12-26: "missing data is skipped and an annotation is added".
- The site matches records, counts arrests and holds the range labels: not chosen. AGENTS.md "The Site Is A View Of The Database" forbids site-side relationship, category and count logic; intake supplies the rows.
- A foreign key from the personnel arrest profile to the agency arrest profile: not chosen. The owner dropped it on 2026-11-22 ("No new arrest FK column"); `import-arrest-records` replaces both profile tables with views over arrest records.
- Other range cut points: not chosen. Owner, 2026-12-25: "Keep today's bands". Intake owns the ranges, so changing them is an intake change and needs no site change.
- Show the Census margin of error: not chosen. Ranges use the point estimate. Intake stores the margin of error, so it can be added later.

## Risks and Limits

- Percentage and Share of agency arrests use different totals. Readers may compare them; once the Share of agency arrests column is built, the info icon says not to compare them, and the page note says they use different totals.
- Many arrests can be in no row when home addresses do not match a census tract or income estimate (Irving agency: 12,053 of 41,211). The table shows no row for them, so the Percentage column need not add up to 100% (Irving agency: 70.8%). The sentence under the table and the agency's annotation give the number.
- The band rows do not add up to the assignment's arrest total: a booking with incidents at two home addresses can be in two bands, and a booking with no band is in none.
- Only the Irving arrests source supplies income evidence today.
- A stored estimate of 250,000 means 250,000 or more. It falls in "$150,000 or more" either way, so ranges are not affected.
- The page does not name the Census survey period.
- "Median" is not a stored name: `census_tract_household_income` stores no name for the measure, and the word comes from the ACS table intake acquires (B19013, median household income). The neighborhood is the census tract intake's geocoder matched to the address. That `Booking_Address` is the arrested person's home address is intake's mapping (`arrest_incident.arrestee_home_address`, intake `import-arrest-records` design D1); Irving PD has not confirmed it. The question is in a data request to Irving PD that is drafted outside this repository and not yet sent.
- One invalid row set fails the whole personnel load. This is the intended loud failure.
- The income table cannot ship until intake PR #107 is on intake `main`. Its Share of agency arrests column cannot be built until intake supplies the agency counts. The source line reads `site_arrest_coverage.source_namespace`, which is on the same intake pull request.

## Impact

- Specs: `personnel-arrest-income` (new), `arrest-records` (modified), `public-record-coverage` (modified).
- Files (website): Create `src/lib/data/arrest-income.ts`, `tests/e2e/arrest-income.spec.ts`; Modify `src/lib/data/arrest-profiles.ts`, `scripts/validate-schema-contract.mjs`, `src/components/PersonnelArrestProfiles.astro`, `src/lib/data/EGM.md`, `src/components/EGM.md`.
- Intake: the `income_band` rows and the band records, in `import-arrest-records` (built, not merged).
- This is descriptive data, not evidence of targeting or of anyone's personal income.

## Coordination with map-arrests-by-beat

Only this change's delta modifies the arrest-records requirement "Personnel profiles preserve current import count units"; the delta of map-arrests-by-beat modifies only "Agency arrest display is deferred". This change's delta includes the beat-map scenario (`arrest_beat` rows as named count maps, capability `arrest-beat-maps`) and the income and hidden-table detail. Archive map-arrests-by-beat first, then this change, so the capability `arrest-beat-maps` exists when this delta's text names it. The part of the requirement that reads the count tables from `site_arrest_breakdown` is built by map-arrests-by-beat task 3.11, in one commit with its task 3.2 and this change's **Source line** task. The tables of charges by offense keep the charge text as stored and read the `charge_literal` rows (owner, 2026-12-28: "keep it as text (as it was before) and standardization will happen later"; map-arrests-by-beat design.md "Charge tables"); this delta names `charge_literal` and no `charge_code` table. This delta also adds the requirement "Personnel arrest section wording" to `arrest-records` (the introduction, months as month and year, charge text and no charge code), which map-arrests-by-beat task 3.11 builds.
