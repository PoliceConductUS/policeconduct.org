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
