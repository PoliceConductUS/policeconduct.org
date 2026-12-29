# arrest-beat-maps Specification

## Purpose

Define the maps of arrests by police beat on personnel and agency pages: which beats are drawn, their order and wording, the counts they show, and the sentence for arrests with no beat recorded.

## Requirements

### Requirement: Named count maps

Personnel and agency pages SHALL display police beat polygons labeled with beat name and arrest count. Counts SHALL come from the `arrest_beat` rows of `site_arrest_breakdown`, the period from `site_arrest_coverage`, and boundaries from `police_beat`. A map SHALL show its recorded period and the rows the database has, with no row for arrests with no beat, no total line, and no count computed by the site. The count list SHALL remain available without JavaScript.

#### Scenario: Arrest with no beat

- **WHEN** no incident of an arrest is placed in a police beat
- **THEN** the arrest is in no beat row, and the map and the count list show no row for it

#### Scenario: No total line

- **WHEN** a map and its count list are shown
- **THEN** the list shows each beat and its count, and neither the map nor the list shows a total

#### Scenario: Booking in two beats

- **WHEN** a booking has one incident in one beat and another incident in a second beat
- **THEN** each of the two beats shows a count that includes that booking, as `site_arrest_breakdown` stores it

#### Scenario: Annotation for arrests with no beat

- **WHEN** intake records an active annotation whose subject is the agency because some of its arrests have no beat, and the agency has a page
- **THEN** the agency page shows that annotation through `RecordDataNotes`, with the message stored on the annotation

#### Scenario: No beat data

- **WHEN** a scope has no `arrest_beat` rows in `site_arrest_breakdown`
- **THEN** no beat map is shown for that scope

#### Scenario: JavaScript off

- **WHEN** a visitor opens the page with JavaScript off
- **THEN** the visitor can open the count list and see every drawn beat with its count, and sees no empty map box and no drag or zoom instructions

### Requirement: Beat order

A map and its count list SHALL show the beats in the order of `police_beat.code`, compared as `Intl.Collator("en", { numeric: true })` compares them.

#### Scenario: Beat order

- **WHEN** a scope has `arrest_beat` rows for the beats with the codes 22, 9 and 21
- **THEN** the map's count list shows them in the order 9, 21, 22

### Requirement: Personnel arrests with no beat

A personnel page SHALL say how many of an `agency_personnel` scope's arrests have no beat when the scope's `site_arrest_coverage.arrest_without_beat_count` is above zero: directly under the count list of the scope's map and outside the list's `<details>` element, or alone in the assignment's arrest section when the scope has no map. The site SHALL NOT compute that count.

#### Scenario: Personnel arrests with no beat

- **WHEN** `site_arrest_coverage.arrest_without_beat_count` is 165 for the `agency_personnel` scope of a personnel map
- **THEN** the assignment's arrest section shows "No police beat is recorded for 165 of this officer's arrests." directly under the map's count list, with the list closed or open and with JavaScript on and off

#### Scenario: Every personnel arrest has a beat

- **WHEN** that stored count is 0
- **THEN** the assignment's arrest section shows no sentence about arrests with no beat

#### Scenario: No arrest of the assignment has a beat

- **WHEN** an `agency_personnel` scope has no `arrest_beat` rows and its `site_arrest_coverage.arrest_without_beat_count` is 6
- **THEN** the personnel page shows no beat map for that assignment, and the assignment's arrest section shows "No police beat is recorded for 6 of this officer's arrests."

### Requirement: Place of the personnel map

In an assignment's arrest section the beat map and its sentence about arrests with no beat SHALL come last: after the count tables, and after the income table and its sentence (capability `personnel-arrest-income`).

#### Scenario: Count tables, income table and map

- **WHEN** an assignment's arrest section has count tables, an income table with its sentence and a beat map with its sentence
- **THEN** the count tables come first, then the income table and its sentence, then the beat map and its sentence

#### Scenario: No income table and no map

- **WHEN** an assignment has no income table and no beat map, and both of its stored counts are above zero
- **THEN** the sentence about neighborhood income comes first and the sentence about beats comes after it, both after the count tables

### Requirement: Beats drawn

A map SHALL draw exactly the beats in its scope's `arrest_beat` rows of `site_arrest_breakdown`, whether the city marks the beat active or inactive. A grouped view has no row for a beat with no arrests.

#### Scenario: Beat with no arrests

- **WHEN** a `police_beat` row has no arrests in a map's scope
- **THEN** that map does not draw the boundary or list it in the count list

#### Scenario: Inactive beat with arrests

- **WHEN** the city marks a beat inactive and the map's scope has arrests in that beat
- **THEN** the map draws that beat with its name and count

### Requirement: Map wording

Each map SHALL have the heading "Arrests by police beat", SHALL show its recorded period as month and year, and SHALL state that the boundaries are one supplied snapshot with no dates. Personnel maps SHALL have the caption "Arrests where this officer was the arresting officer". Beat names SHALL be shown as stored in `police_beat.name`. An agency map SHALL show "Source: " followed by the agency scope's `site_arrest_coverage.source_namespace` as stored.

#### Scenario: Map heading

- **WHEN** a visitor opens an agency page or a personnel page with a beat map
- **THEN** the map's heading is "Arrests by police beat", and no text or accessible name of the map says "patrol beat"

#### Scenario: Map period

- **WHEN** the stored `first_month` of a map's scope is `2020-01` and its `last_month` is `2026-04`
- **THEN** the map shows "January 2020 to April 2026"

#### Scenario: Personnel map caption

- **WHEN** a visitor opens a personnel page with a beat map
- **THEN** the map's caption is "Arrests where this officer was the arresting officer", and the map states that the boundaries are one snapshot with no dates

#### Scenario: Agency map caption

- **WHEN** a visitor opens an agency page with a beat map
- **THEN** the map's caption is "Agency arrests", and the map shows its recorded period as month and year (for example "January 2024 to December 2024") and states that the boundaries are one snapshot with no dates

#### Scenario: Agency map source

- **WHEN** a visitor opens an agency page with a beat map and the agency scope's `site_arrest_coverage.source_namespace` is `gov/irvingtx/arrests`
- **THEN** the text under the map contains "Source: gov/irvingtx/arrests.", with JavaScript on and off

### Requirement: Beat count checks

The site build SHALL stop with an error when a beat count is below 1, when the `bucket` of an `arrest_beat` row is the ID of no `police_beat` row, or when that `police_beat` row has no Polygon or MultiPolygon geometry. Each error SHALL name its row: the beat code, or the `bucket` when no `police_beat` row is found.

#### Scenario: Zero count

- **WHEN** an `arrest_beat` row has a count below 1
- **THEN** the site build stops with the error `Invalid arrest beat count {code}`, which names the beat code

#### Scenario: Missing boundary

- **WHEN** the `bucket` of an `arrest_beat` row is the ID of no `police_beat` row
- **THEN** the site build stops with the error `Missing police beat for arrest breakdown row {bucket}`, which names the row's `bucket`

#### Scenario: Invalid boundary

- **WHEN** the `police_beat` row of an `arrest_beat` row has no Polygon or MultiPolygon geometry
- **THEN** the site build stops with the error `Invalid arrest beat boundary {code}`, which names the beat code

### Requirement: Beat counts and the scope's total

The site SHALL NOT require the beat counts to add up to the scope's `arrest_count` in `site_arrest_coverage`: a booking counts once in each beat any of its incidents has, and a booking with no beat is in no row.

#### Scenario: Counts do not add up to the total

- **WHEN** the beat counts of a scope sum to more or less than the scope's `arrest_count`
- **THEN** the site build does not stop, and the map shows the rows as stored

### Requirement: Personnel map scope

A personnel map SHALL show the counts of one `agency_personnel` row from the personnel scope of `site_arrest_coverage` and `site_arrest_breakdown`, with the boundaries of the `police_beat` rows those beat rows name. That scope counts the bookings linked to the `agency_personnel` row with the role `arresting`. The site SHALL NOT match records by source, months, names, codes or any other value.

#### Scenario: Assignment with arrests

- **WHEN** a person has an `agency_personnel` row with `arrest_beat` rows in `site_arrest_breakdown`
- **THEN** the personnel page shows a map inside that assignment's arrest section, with its own counts and the `police_beat` boundaries those rows name

#### Scenario: Assignment with no beat rows

- **WHEN** a person's `agency_personnel` row has no `arrest_beat` rows
- **THEN** the personnel page shows no beat map for that assignment

### Requirement: Agency totals and scope

Agency maps SHALL use the agency scope of `site_arrest_coverage` and `site_arrest_breakdown`, which counts every booking of the agency and is never the sum of personnel counts. Maps SHALL appear only on personnel and agency pages.

#### Scenario: Booking with several officers

- **WHEN** a booking is linked to an arresting officer and to other personnel in other roles
- **THEN** the agency map counts that booking once in each of its beats, and only the arresting officer's personnel map counts it

#### Scenario: Booking with no identified officer

- **WHEN** a booking has no `arrest_agency_personnel` row with the role `arresting`
- **THEN** the agency map counts it and no personnel map counts it

#### Scenario: Geographic page

- **WHEN** a visitor opens a city, county, state, or federal index page
- **THEN** the page has no arrest beat map
