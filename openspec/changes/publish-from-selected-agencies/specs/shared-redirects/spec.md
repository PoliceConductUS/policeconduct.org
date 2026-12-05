## ADDED Requirements

### Requirement: A removed URL passes when its page aged out or its list is shorter

For each URL in the prior sitemap that is not built, has no redirect and is not in `route-absences.json`, it SHALL drop a trailing `page/N/` or `watch/{videoId}/` and find the row whose `path` equals that pathname. The URL SHALL pass when that row's `status` is `aged_out`, or when the URL was a `page/N/` page and its list page is built in this build. Every other such URL MUST fail, and the check SHALL print every failure.

#### Scenario: Aged-out agency page

- **WHEN** a prior agency URL is not built and its `page_path` row is `aged_out`
- **THEN** the URL passes and returns the site's 404

#### Scenario: Published page is missing

- **WHEN** a prior URL is not built and its `page_path` row is `published`
- **THEN** the check fails naming the URL

#### Scenario: URL with no row

- **WHEN** a prior URL is not built, not redirected, not in `route-absences.json` and has no `page_path` row
- **THEN** the check fails naming the URL

#### Scenario: Shorter list

- **WHEN** a prior `page/2/` URL is not built and its list page is built
- **THEN** the URL passes

#### Scenario: Watch page of an aged-out case

- **WHEN** a prior `watch/{videoId}/` URL is not built and its case's `page_path` row is `aged_out`
- **THEN** the URL passes

#### Scenario: Many failures

- **WHEN** more than 50 URLs fail
- **THEN** the check prints all of them

### Requirement: The redirect check reads the build's page list

`scripts/verify-redirect-coverage.mjs` SHALL read `.release/page-path.json`. A missing or malformed file MUST fail the check, as a missing redirect map does.

#### Scenario: Page list file is missing

- **WHEN** `.release/page-path.json` is missing or is not a JSON array
- **THEN** the check fails

### Requirement: Database redirects target published pages

`scripts/generate-redirect-map.mjs` SHALL read paths from `page_path`. A redirect built from database rows SHALL target only the path of a `published` row, or a `watch/` page under one. Fixed redirects SHALL be unchanged.

#### Scenario: Redirect to an aged-out list

- **WHEN** a database redirect would target a path whose `page_path` row is `aged_out`
- **THEN** no such redirect is written

## MODIFIED Requirements

### Requirement: Legacy agency collections reach existing civic indexes

Legacy state and federal agency collection URLs and their pagination SHALL redirect to the corresponding civic index only when its HTML exists in the build. The federal civil litigation collection SHALL redirect to the existing federal index.

#### Scenario: Agency pagination coverage

- **WHEN** legacy agency pagination redirects are generated
- **THEN** exact entries cover pages derived from published agency counts at 50 records per page
- **AND** the scoped pagination wildcard is retained

#### Scenario: Agency record identity

- **WHEN** an agency record destination is resolved
- **THEN** it uses `agency.location_path_id` joined to `location_path` and the stored agency slug
- **AND** `page_path` selects eligibility only

#### Scenario: A collection index exists

- **WHEN** the corresponding state or federal civic index has generated HTML
- **THEN** legacy agency collection and pagination URLs redirect directly to that index

#### Scenario: A state index is absent

- **WHEN** the civic index has no generated HTML
- **THEN** no collection redirect is emitted to that missing destination
- **AND** individual record URLs are not redirected to unrelated indexes
