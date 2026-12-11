## ADDED Requirements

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

- **WHEN** an agency has an `agency_arrest_profile` linked by `agency_id`
- **THEN** its canonical agency page does not display arrest profiles while the agency presentation is deferred
- **AND** imported agency profiles remain available in the data layer and personnel arrest profiles remain visible on personnel pages

#### Scenario: Personnel has arrest profiles

- **WHEN** arrest profiles are linked to a person's agency assignments
- **THEN** the personnel page renders each profile's agency, source, covered months, recorded total, and every stored one-dimensional count breakdown among the sixteen supported dimensions
- **AND** counts have shares using their respective arrest, charge-row, or distinct reported charge-record totals; district codes retain source meaning; residential tracts do not represent arrest locations; and no causal claim is made

#### Scenario: Stored optional public facts exist

- **WHEN** a report has narrative facts or a requested outcome, a civil case has a closing date, or a personnel record has a death source
- **THEN** the corresponding page shows those facts with clear labels and source links
- **AND** absent optional facts are omitted

## REMOVED Requirements

### Requirement: Useful public records are available on visitor pages

**Reason**: An agency page now depends on intake's `selected_agency`, not on an assignment with no end date.

**Migration**: See "Visitor pages show the records intake publishes".
