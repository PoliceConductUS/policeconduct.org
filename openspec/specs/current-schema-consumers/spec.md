# current-schema-consumers Specification

## Purpose

Keep site consumers aligned with the current database schema while preserving canonical identity, surviving public records, and strict required-data validation.

## Requirements

### Requirement: Site consumers use the current database schema

The site MUST build and render without querying the ten tables dropped by migration `20260928234246_drop_empty_tables.sql`. It SHALL remove obsolete fields and displays, preserve surviving evidence and identity sources, and retain strict validation for still-required tables.

#### Scenario: Current database lacks retired tables

- **WHEN** schema checks, projection refresh, redirects, and affected pages run against the current database
- **THEN** they do not query dropped tables
- **AND** surviving agency, personnel, report, and civil-case information remains available
- **AND** no inferred relationships or fabricated counts are introduced

#### Scenario: A still-required table is missing

- **WHEN** a required surviving table is absent
- **THEN** validation fails explicitly

#### Scenario: Personnel contribution forms are opened

- **WHEN** a visitor opens the personnel suggestion or edit form
- **THEN** the existing form remains enabled

### Requirement: Federal offices are listed through their direct parent relationship

The site MUST identify federal branch agencies through `agency.parent_federal_agency_id` referencing `federal_agency.id`. Federal listings, counts, parent links, and legacy redirects SHALL use this replacement relationship. A federal office has a page exactly when intake's `selected_agency` selects it, by the same rule as every other agency (intake change `remove-federal-offices`, owner, 2026-12-12).

#### Scenario: Federal office is not selected

- **WHEN** an agency has a parent_federal_agency_id and no published `page_path` row
- **THEN** its federal directory lists it as text, with no link

#### Scenario: Reader browses federal offices

- **WHEN** a federal directory or detail page is loaded
- **THEN** branch counts and office lists match the direct FK relationships
- **AND** each office with a published page links to its database-backed canonical agency path
- **AND** its agency page links back to its federal parent

### Requirement: The build refreshes intake projections for one as-of date

`scripts/refresh-build-projections.mjs` SHALL run only `select public.refresh_site_projections($1)`, with `$1` the `SITE_AS_OF` environment variable or, when it is unset, the UTC date. When `RELEASE_ID` is set it SHALL write the returned `refreshed_at` to `.release/refreshed-at` and every `page_path` row, as a JSON array of objects with the row's columns, to `.release/page-path.json`.

#### Scenario: Build with a fixed date

- **WHEN** `SITE_AS_OF=2026-12-03 npm run build` runs
- **THEN** the refresh is called with `2026-12-03`
- **AND** `.release/refreshed-at` and `.release/page-path.json` hold that refresh's `refreshed_at` and rows

#### Scenario: The refresh raises

- **WHEN** `refresh_site_projections` raises
- **THEN** the build fails and writes no release files

### Requirement: A build fails when another refresh replaced its data

`scripts/build-release.mjs` SHALL remove `.release/refreshed-at` and `.release/page-path.json` at start, and SHALL run `scripts/verify-refresh-unchanged.mjs` after `scripts/write-release-news.mjs` and before writing `.release/id`. That script MUST exit non-zero when `site_refresh.refreshed_at` no longer equals `.release/refreshed-at`.

#### Scenario: Another refresh runs during the build

- **WHEN** another worktree refreshes the shared database after the build's refresh and before `.release/id` is written
- **THEN** `scripts/verify-refresh-unchanged.mjs` exits non-zero and the build fails

### Requirement: The site reads intake's page views

The site MUST NOT read or write `build_page_payload`, `agency_zip_index` or `location_path_closure`. Every page, list and count SHALL read PR #99's `site_*` views and `page_path`. `scripts/validate-schema-contract.mjs` SHALL read columns from `pg_attribute`, so materialized views are found.

#### Scenario: Count views are materialized

- **WHEN** the schema contract checks `site_agency_count`, `site_federal_agency_count`, `site_personnel_state_count` and `site_personnel_count`
- **THEN** it finds them as materialized views

#### Scenario: A dropped table is referenced

- **WHEN** any site code queries `build_page_payload`, `agency_zip_index` or `location_path_closure`
- **THEN** the build fails
