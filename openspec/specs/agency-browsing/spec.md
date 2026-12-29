# agency-browsing Specification

## Purpose

Limit generated agency offices to those with current personnel, let readers filter rosters to personnel with discipline actions, and keep excluded agencies recorded in personnel history.

## Requirements

### Requirement: Personnel can be filtered by discipline

Agency personnel rosters SHALL offer a checkbox labeled "With discipline actions" that retains only rows whose personnel have at least one direct discipline record, regardless of agency linkage. This checkbox rule is superseded by the approved `filter-roster-by-personnel-discipline` change; existing agency-linked count labels and agency totals retain their meaning. It SHALL combine with existing status and name filters, update the result summary and empty state, and work on small rosters.

#### Scenario: Filters combine

- **WHEN** discipline-only, current status and a name search are selected
- **THEN** only rows matching all three criteria remain visible

#### Scenario: Checkbox is cleared

- **WHEN** the visitor clears the discipline checkbox
- **THEN** rows matching the remaining filters become visible again

### Requirement: Personnel history links only published agencies

Personnel pages SHALL load assignment agency identity from agency and its exact location_path, independently of page eligibility. They SHALL show every assignment, link the agency only when its `page_path` row is `published`, display other agency names as text, and continue failing if the required agency identity is missing.

#### Scenario: Former agency has no published page

- **WHEN** a personnel profile has a recorded assignment at an agency without a published `page_path` row
- **THEN** its profile shows the recorded assignment without linking to an ungenerated agency page

### Requirement: Agency pages follow intake selection

Agency page generation, office navigation and redirects built from database rows SHALL include an agency exactly when its `page_path` row is `published`. Rosters SHALL list every person with an `agency_personnel` row at the agency, one entry per person.

#### Scenario: Agency aged out

- **WHEN** an agency's `page_path` row is `aged_out`
- **THEN** it has no generated route, office directory entry or database redirect target
