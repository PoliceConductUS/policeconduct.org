## ADDED Requirements

### Requirement: Neighborhood income distribution table

When an agency assignment has `income_band` rows in `site_arrest_breakdown`, the personnel arrest display SHALL show a table with one row for each, ordered by `household_income_band.lower_limit`, with the columns Estimated household income, Count and Percentage, no Total row, and a note under it. A row without its label or count SHALL fail the build. The site SHALL NOT count, filter or label rows, or add a row for arrests with no income band.

#### Scenario: Income ranges

- **WHEN** an agency assignment has `income_band` rows
- **THEN** the table shows one row for each, with the stored `household_income_band.label` and the stored `arrest_count`

#### Scenario: Caption and columns

- **WHEN** the table is displayed
- **THEN** its caption is "Estimated household income" and its column headers are "Estimated household income", "Count" and "Percentage"
- **AND** it has no Share of agency arrests column while intake supplies no agency count for the rows

#### Scenario: No Total row

- **WHEN** the table is displayed
- **THEN** it shows the stored income rows only, with no Total row

#### Scenario: No income rows stored

- **WHEN** an agency assignment has no `income_band` rows
- **THEN** no income table is shown for it

#### Scenario: Arrest with no income band

- **WHEN** an arrest has no home census tract, or its tract has no income estimate
- **THEN** it is in no row, and the table shows no Unknown row or other row for it

#### Scenario: Booking in two income bands

- **WHEN** a booking has incidents whose home tracts are in two income bands
- **THEN** each of the two rows shows a count that includes that booking, as `site_arrest_breakdown` stores it

#### Scenario: Rows do not add up to the total

- **WHEN** the counts of an assignment's `income_band` rows sum to more or less than its `arrest_count` in `site_arrest_coverage`
- **THEN** the build does not stop, and the table shows the rows as stored

#### Scenario: Agency annotations

- **WHEN** the agency has annotations recorded for it
- **THEN** its agency page shows them as stored

#### Scenario: Invalid income rows

- **WHEN** an `income_band` row has no numeric count
- **THEN** the build fails with the error `Invalid income row {index} for arrest scope {scopeId}`, which names the agency assignment's arrest scope

#### Scenario: Income row with no band record

- **WHEN** an `income_band` row's `bucket` is the ID of no `household_income_band` row
- **THEN** the left join gives the row no label, and the build fails with the same named error
- **AND** the row is not dropped, and no label is shown in its place

#### Scenario: Public explanation

- **WHEN** the table is displayed
- **THEN** the note under it reads "Each row counts arrests by the household income of the neighborhood where the arrested person's home address is. The home address comes from the arrest record. The neighborhood is the census tract that address is in, and the income is the Census estimate of the middle (median) yearly household income there. It is not the arrested person's own income, and it is not where the arrest took place. An arrest whose record lists home addresses in more than one income range counts once in each."

### Requirement: Share of agency arrests column

This requirement applies once intake stores, for each `income_band` row of an `agency_personnel` scope, the agency's arrest count for that band in the assignment's months (the agency count). Until then the table SHALL have no Share of agency arrests column, info button or Share sentences. From then it SHALL have a fourth column, Share of agency arrests: the row's `arrest_count` divided by its agency count, with an info button. A row without a numeric agency count SHALL fail the build.

#### Scenario: Same-range comparison

- **WHEN** a personnel member has 100 arrests in a range and the row's stored agency count is 2500
- **THEN** Count is 100 and Share of agency arrests is 4.0%
- **AND** Share of agency arrests divides by the row's stored agency count

#### Scenario: Stored agency counts

- **WHEN** a stored row has an agency count
- **THEN** Share of agency arrests uses that count, and the site computes no agency count of its own

#### Scenario: Row without an agency count

- **WHEN** the column is built and an `income_band` row has no numeric agency count
- **THEN** the build fails with the error `Invalid income row {index} for arrest scope {scopeId}`

#### Scenario: Share of agency arrests explanation

- **WHEN** the table is displayed with the Share of agency arrests column
- **THEN** the Share of agency arrests header has an info button that a visitor can open by mouse, touch, or keyboard
- **AND** the button has the accessible name "About Share of agency arrests" and shows the explanation "Arrests where this officer was the arresting officer, as a share of the agency's arrests in the same row. Only agency arrests in the same months count. This uses a different total than Percentage, so do not compare the two columns."

#### Scenario: Share sentences of the note

- **WHEN** the table is displayed with the Share of agency arrests column, for a scope whose stored `first_month` and `last_month` are both `2024-01`
- **THEN** the note under the table ends "Share of agency arrests is this officer's arrests in a row as a share of the agency's arrests in that row, in the same recorded months (January 2024 to January 2024). Percentage and Share of agency arrests divide by different totals."

### Requirement: Place of the income table

The income table, its note and its sentence SHALL come after the count tables of the assignment's arrest section and before the beat map and its sentence (capability `arrest-beat-maps`).

#### Scenario: Place in the arrest section

- **WHEN** an assignment's arrest section has count tables, an income table and a beat map
- **THEN** the income table, then its note, then its sentence come after the count tables and before the beat map and its sentence

### Requirement: Percentage and arrests with no neighborhood income

Percentage SHALL be the row's `arrest_count` divided by the scope's `arrest_count` in `site_arrest_coverage`; the site computes neither count. When the scope's `site_arrest_coverage.arrest_without_income_band_count` is above zero, the page SHALL say how many of the assignment's arrests have no neighborhood income: under the income table, or alone in the assignment's arrest section when the assignment has no income table.

#### Scenario: Percentage of all arrests

- **WHEN** a row's `arrest_count` is 16248 and the scope's `arrest_count` in `site_arrest_coverage` is 41211
- **THEN** Percentage is 39.4%
- **AND** the Percentage column is not required to add up to 100%

#### Scenario: Arrests with no neighborhood income

- **WHEN** `site_arrest_coverage.arrest_without_income_band_count` is 12 for an agency assignment that has an income table
- **THEN** the page shows "No neighborhood income is recorded for 12 of this officer's arrests." under the table

#### Scenario: Every arrest has a neighborhood income

- **WHEN** that stored count is 0
- **THEN** the page shows no sentence about arrests with no neighborhood income

#### Scenario: No arrest of the assignment has a neighborhood income

- **WHEN** an agency assignment has no `income_band` rows and its `site_arrest_coverage.arrest_without_income_band_count` is 6
- **THEN** the page shows no income table for that assignment, and the assignment's arrest section shows "No neighborhood income is recorded for 6 of this officer's arrests."

### Requirement: Income rows come from stored data

Income rows, their labels and their counts SHALL come from `site_arrest_breakdown` and `household_income_band`, which intake supplies. The site SHALL left-join a row to its band (`household_income_band`) by the band ID in `bucket`, so a row with no band keeps its place and fails the build. The site SHALL NOT match records by source, months, codes or labels, count arrests, compute a missing-data row or a total, or filter by month.

#### Scenario: Stored labels

- **WHEN** intake supplies the income rows for an agency assignment
- **THEN** the table shows the `household_income_band.label` of each row, and the site adds no labels of its own

#### Scenario: Stored counts

- **WHEN** a row has an `arrest_count`
- **THEN** Count shows that number, and the site computes no count of its own
