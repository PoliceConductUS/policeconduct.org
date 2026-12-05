## ADDED Requirements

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

## REMOVED Requirements

### Requirement: Excluded agencies remain recorded in personnel history

**Reason**: Agency links in personnel history now follow `page_path`, not current personnel.

**Migration**: See "Personnel history links only published agencies".

### Requirement: Agency offices require current personnel

**Reason**: Intake's `selected_agency` replaces the `end_date IS NULL` rule; an agency with a `Former` row inside the state's filing period, and every federal office, now has a page.

**Migration**: Agency routes read `page_path`; see "Agency pages follow intake selection".
