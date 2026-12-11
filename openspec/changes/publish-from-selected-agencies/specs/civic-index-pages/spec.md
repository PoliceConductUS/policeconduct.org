## ADDED Requirements

### Requirement: Lists and counts hold reached rows

Location pages, index pages, list routes and home-page lists and counts SHALL hold reached rows only, as intake's `site_*` views and `page_path` give them. A list route with a `page_path` row SHALL be built exactly when that row is `published`, and no `page/N/` past a list's last page SHALL be built. A linked count SHALL equal the length of the list it links to.

#### Scenario: Empty list route

- **WHEN** a location's `civil-cases/` list has no rows as a published page shows them
- **THEN** that route is not built and no count links to it

#### Scenario: Linked count matches its list

- **WHEN** an agency page shows its personnel total
- **THEN** it equals the `personnel/` list length, one entry per person, and the `Current`, `Unknown` and `Former` subcounts are unlinked

#### Scenario: Federal agency topic without a published row

- **WHEN** a federal agency's `personnel/`, `reports/` or `civil-cases/` route has no `published` `topic` row in `page_path`
- **THEN** that route is not built and the federal agency page shows that topic's count as text

#### Scenario: Federal agency personnel total

- **WHEN** a federal agency page shows its personnel total
- **THEN** it is `site_federal_agency_page.personnel_count`, and the `current` subcount is unlinked

#### Scenario: Agency with only other-job cases

- **WHEN** an agency's staff have civil cases only from other jobs
- **THEN** the agency has a `civil-cases/` page showing the "Cases from staff members' other jobs" section

### Requirement: Site-wide lists hold reached rows

`/personnel/` SHALL list reached personnel with a `Current` row. `/find-records/data.json` SHALL hold reached rows only. The home page SHALL show a `coverage_homepage_placements` row only when its `coverage_links` row is reached.

#### Scenario: Person with only former rows

- **WHEN** a reached person has no `Current` row
- **THEN** `/personnel/` does not list them and their profile page is still built

#### Scenario: Home placement of an unreached coverage link

- **WHEN** a home placement's `coverage_links` row is not reached
- **THEN** the placement is hidden
