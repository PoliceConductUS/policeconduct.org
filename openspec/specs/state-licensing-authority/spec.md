# state-licensing-authority Specification

## Purpose

Expose each recorded state licensing authority at its exact database-backed route and present attributed records without guessing identities or missing values.

## Requirements

### Requirement: State authority route

The website MUST expose a recorded state's single licensing authority at its exact database-backed state path followed by licensing-authority/, and its `data-annotations/` subpage, exactly when the authority's `page_path` row is `published`. Page rendering MUST reload by exact state path and reject missing, non-state or duplicate authority matches. Static path enumeration MUST pass params only.

#### Scenario: Recorded authority

- **WHEN** a state has one reached licensing authority linked by location_path_id
- **THEN** the route shows its stored name and official website with canonical metadata and state breadcrumbs

#### Scenario: Authority not reached

- **WHEN** a licensing authority has no `published` `page_path` row
- **THEN** its route and subpage are not built

#### Scenario: Invalid authority identity

- **WHEN** a route has no exact state authority or multiple authorities
- **THEN** resolution fails rather than guessing or selecting the first record

### Requirement: Attributed authority records

The page MUST show license counts and action summaries through authority_license and directly attributed discipline through discipline.licensing_authority_id. Empty sections MUST be omitted. Education MUST NOT be attributed to an authority without an explicit stored relationship. Counts and labels MUST describe recorded facts without causal or evaluative claims.

#### Scenario: Discipline records

- **WHEN** directly attributed discipline exists
- **THEN** the page displays the recorded action and supplied dates/case, and links available source documents
- **AND** it links to the person's profile when that person's `page_path` row is `published`, and shows the name as text otherwise

#### Scenario: Identity-only authority

- **WHEN** an authority has no linked records
- **THEN** its identity and official website appear without fabricated activity or empty-value claims

### Requirement: Authority discovery

State pages and personnel license authority labels MUST link to the authority page using its database-backed state path when the authority's `page_path` row is `published`, and show its name as text otherwise.

#### Scenario: State or personnel navigation

- **WHEN** the page has a linked authority with a published page
- **THEN** a reader can navigate to that authority's internal page

### Requirement: Sourced manual authorities

Manual authorities MUST have verified official names/websites and exact existing state references, and MUST use intake's persisted source identity and mutation pipeline. Existing authority IDs MUST be preserved. Evidence URLs MUST remain auditable. Only verified general police officer licensing/certification bodies SHALL be added; unresolved identities SHALL be reported rather than invented.

#### Scenario: Manual authority import

- **WHEN** a verified missing authority is acquired and applied
- **THEN** its durable manual record, canonical mapping, database authority row and state route agree
