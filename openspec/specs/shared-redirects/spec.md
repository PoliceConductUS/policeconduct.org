# shared-redirects Specification

## Purpose

Give production and preview the same redirect routing and map format, load redirect maps safely during publication, and keep legacy agency and collection URLs leading to existing pages.

## Requirements

### Requirement: Redirect semantics are shared across environments

Every host either distribution serves SHALL use the same redirect mechanism. Redirects SHALL NOT be stored as KVS keys, the router SHALL NOT look up redirects, and there SHALL be no wildcard redirects. `<folder>` is the top-level folder the host serves: the release commit in production, the host label in preview.

#### Scenario: A mapped legacy URL is requested

- **WHEN** a request path has a redirect file in the served folder
- **THEN** the response is HTTP 301 to the stored target on the same host, preserving query parameters
- **AND** the response carries no `x-amz-meta-redirect-location`, `etag` or `last-modified`

#### Scenario: A redirect's target changes

- **WHEN** a browser that already followed a redirect requests the old URL again after its target changed
- **THEN** it gets a 301 to the new target

#### Scenario: A current page is requested

- **WHEN** the served folder has a page at the requested path
- **THEN** that page is served, because no redirect is written at a path that has a page

#### Scenario: A path under an old wildcard is requested

- **WHEN** a request path matched a `/*` entry of the old redirect map (for example under `/videos/`) and has no redirect file
- **THEN** the response is the normal 404

### Requirement: Coverage includes generated noindex pages

The coverage checker SHALL recognize generated HTML routes omitted from the sitemap, including submission forms, while rejecting missing redirect destinations and redirect chains.

#### Scenario: A redirect targets a noindex form

- **WHEN** a redirect destination has generated HTML but is excluded from the sitemap
- **THEN** the coverage checker accepts the destination without changing its indexing policy

### Requirement: Redirects are files beside the pages

Redirects SHALL be empty S3 objects in `<folder>/`, each at the file name the router asks for and each carrying its target in the S3 metadata header `x-amz-meta-redirect-location`.

#### Scenario: A preview host is requested

- **WHEN** `pr-58.preview.<domain>/old/` is requested and `pr-58/old/index.html` is a redirect file
- **THEN** the response is a 301 to its target

#### Scenario: A release host is requested

- **WHEN** `<commit>.release.<domain>/old/` is requested and the release has no such page
- **THEN** that release's own redirect file answers with a 301 if it exists

#### Scenario: No page and no redirect

- **WHEN** the served folder has no file for the path
- **THEN** the response is the normal 404 page

### Requirement: The redirect build writes only redirects

The redirect build SHALL write only redirect files and their list, in the folder of its target. It SHALL NOT write at a path that has a page, and SHALL delete only files that the folder's earlier list names as redirects. A preview run SHALL NOT call the production bucket.

#### Scenario: The folder holds another build

- **WHEN** the `build-commit` metadata of `<folder>/404.html` is not the target commit
- **THEN** the redirect build stops before writing any file

#### Scenario: Invalid redirect set

- **WHEN** the coverage check fails, a path breaks the path rules, or one old path has two different targets
- **THEN** the redirect build stops before writing any file

#### Scenario: Rerun for the same folder

- **WHEN** the redirect build runs again for a folder
- **THEN** it writes every file of the set and deletes the earlier redirects the set does not hold

#### Scenario: A redirect write fails

- **WHEN** a file still fails to upload or delete after its retries
- **THEN** the redirect build exits non-zero and does not write the list
- **AND** the deploy stops before it publishes

#### Scenario: Promotion without redirects

- **WHEN** production promotion is asked for a release with no `<commit>/_redirect-map.json`
- **THEN** it stops before changing the `current` key

### Requirement: Every site publishes its redirect list

The redirect build SHALL write the full set as `<folder>/_redirect-map.json` after every other file, so a host serves its own list at `/_redirect-map.json`.

#### Scenario: The next redirect build

- **WHEN** a redirect build reads the redirects `www` serves
- **THEN** it reads `/_redirect-map.json` from `www`, for the first run and for every later run

### Requirement: A redirect build derives the redirect set

Each run SHALL derive the full redirect set: the exact redirects `www` serves, pointed at current pages, plus one redirect for each `www` sitemap path whose page moved. Nothing SHALL be committed. The redirect build SHALL report every old path with no target, with the reason.

#### Scenario: Choosing the target

- **WHEN** `npm run redirects:build -- [<commit>]` runs
- **THEN** it targets that release, or the tip of `origin/main` when no commit is named
- **AND** `npm run redirects:build:preview -- <label>` targets that preview folder

#### Scenario: A deploy

- **WHEN** `npm run deploy -- <environment>` runs
- **THEN** it derives, checks and writes the set for its own folder

#### Scenario: A page moved

- **WHEN** a `www` sitemap path is not a page in the target and the old page's identity is a page in the target
- **THEN** a redirect to that page is written

#### Scenario: Page that aged out

- **WHEN** a missing path has a page row with status `aged_out`
- **THEN** it gets no redirect, its old page is not read and the owner is not asked

#### Scenario: Numbered list page

- **WHEN** a missing path is `<list>page/<n>/`
- **THEN** its target is the page of that list, at the list's current path, that lists the old page's first entry at the entry's current path, or none when no page lists it

#### Scenario: Old video page

- **WHEN** a missing `www` sitemap path is an old video page
- **THEN** it gets no redirect

#### Scenario: Carried redirect whose target moved

- **WHEN** a redirect `www` serves points to a path that is no longer a page
- **THEN** the new redirect points to that path's own target, so there is no chain
- **AND** the redirect is dropped and reported when that path has no target

#### Scenario: Old path with and without a slash

- **WHEN** `www`'s list holds `/a` and `/a/` with the same target
- **THEN** one redirect file answers both

#### Scenario: Old page without an identifier

- **WHEN** an old page on `www` has no identifier and is not listed in `route-absences.json`
- **THEN** it gets no redirect, and the check fails and names it
- **AND** a carried redirect whose target is that page fails the check and names both paths

#### Scenario: www unreachable

- **WHEN** a request to `www` fails after its retries
- **THEN** the redirect build writes nothing and exits non-zero

#### Scenario: Wrong local build

- **WHEN** the local build is not the target commit, or the preview host does not serve that commit
- **THEN** the redirect build stops before writing

#### Scenario: Production deploy order

- **WHEN** `npm run deploy -- prod` runs
- **THEN** the redirect set is checked before the pages are uploaded, and written after them and before promotion

### Requirement: Redirect exclusions return 404

The committed file `route-absences.json`, with entries `{ path, reason }` of exact paths, SHALL list old URLs that may return 404. The redirect build SHALL create no redirect for, and carry none forward from, a listed path.

#### Scenario: Excluded path

- **WHEN** an old path, from the `www` sitemap or from a carried redirect, is listed
- **THEN** no redirect file is written for it, and the redirect build records the entry's reason

### Requirement: Pages name their record

Each page with a `page_path` row SHALL carry one ld+json `identifier` that names its `entity_kind`, its `entity_id` and its place below that record's own page. No two pages SHALL carry the same identifier. Each numbered list page, except data-annotation lists, SHALL name its listed pages, in page order, in an ld+json `ItemList`.

#### Scenario: Record page and the pages below it

- **WHEN** an agency page and its personnel page are built
- **THEN** both name the same record, and only the second names `personnel/`

#### Scenario: Page without a row

- **WHEN** a page has no `page_path` row (for example the FAQ)
- **THEN** its ld+json has no `identifier`

### Requirement: Every prior URL has an explicit disposition

The redirect build SHALL check its set before it writes. Every `www` sitemap path SHALL be a page, have one redirect to a page, be listed in `route-absences.json`, have a page row with status `aged_out`, or have one of these reasons: old video page, numbered list page with no match, old page returns 404 on `www`, record not in the target. The check SHALL print every failing path.

#### Scenario: Removed page whose row is published

- **WHEN** a missing path has a page row with status `published` and no redirect
- **THEN** the check fails, naming the path

#### Scenario: Record gone from the target

- **WHEN** an old page's record has no page in the target
- **THEN** the path returns 404, and the redirect build lists it by name

#### Scenario: Invalid redirect

- **WHEN** a redirect points to a path that is not a page or is itself an old path, or starts at a page or an excluded path
- **THEN** the check fails

#### Scenario: Unresolved path

- **WHEN** a path is still unresolved at the end of the redirect build
- **THEN** the check fails, naming the path

#### Scenario: Input missing or malformed

- **WHEN** `.release/page-path.json` or `route-absences.json` is missing or malformed
- **THEN** the check fails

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
