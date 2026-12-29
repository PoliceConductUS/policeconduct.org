# public-record-coverage Specification

## Purpose

Make useful stored public records available on canonical visitor pages and verify their coverage in the published preview.

## Requirements

### Requirement: Preview release is fully verified

The release SHALL preserve required-data failures and canonical routing, pass format and aggregate validation, finish the full static build, and publish that build to the existing PR preview.

#### Scenario: Preview is ready for review

- **WHEN** publication is reported complete
- **THEN** committed and synced source matches the published build, expected record pages and assets respond successfully, and coverage evidence accounts for the database tables

### Requirement: Visitor pages show the records intake publishes

The site SHALL account for every public table in a coverage audit and expose useful records through the existing entity pages, without exposing internal bookkeeping as public content. A route with a `page_path` row SHALL be built exactly when that row is `published`.

#### Scenario: Agency is selected

- **WHEN** an agency is in `selected_agency` at the refresh's as-of date
- **THEN** it receives its canonical agency page and appears in location navigation

#### Scenario: Agency is not selected

- **WHEN** an agency is not in `selected_agency` at the refresh's as-of date
- **THEN** it receives no agency page and does not appear in location navigation
- **AND** its rows still show, as text, on the pages of reached rows they relate to

#### Scenario: Agency has an imported arrest profile

- **WHEN** an agency has an agency row in `site_arrest_coverage`
- **THEN** its canonical agency page does not display the arrest breakdowns while the agency presentation is deferred
- **AND** the agency's counts remain available in the data layer and personnel arrest sections remain visible on personnel pages

#### Scenario: Personnel has arrest profiles

- **WHEN** a person's agency assignments have rows in `site_arrest_coverage`
- **THEN** the personnel page renders each assignment's agency, covered months, recorded total, and the public breakdowns listed in the arrest-records capability
- **AND** each assignment's arrest section has the line "Source: " followed by the scope's `site_arrest_coverage.source_namespace` as stored, with no date
- **AND** counts have shares using their respective arrest, charge-row, or distinct reported charge-record totals; and no causal claim is made

#### Scenario: Stored optional public facts exist

- **WHEN** a report has narrative facts or a requested outcome, a civil case has a closing date, or a personnel record has a death source
- **THEN** the corresponding page shows those facts with clear labels and source links
- **AND** absent optional facts are omitted
