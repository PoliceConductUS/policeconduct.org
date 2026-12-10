## MODIFIED Requirements

### Requirement: Redirect semantics are shared across environments

Every host either distribution serves SHALL use the same redirect mechanism. Redirects SHALL NOT be stored as KVS keys, the router SHALL NOT look up redirects, and there SHALL be no wildcard redirects. `<folder>` is the top-level folder the host serves: the release commit in production, the host label in preview.

#### Scenario: A mapped legacy URL is requested

- **WHEN** a request path has no page and no override in the served folder and has a redirect file in `<folder>/redirect/`
- **THEN** the response is HTTP 301 to the stored target on the same host, preserving query parameters
- **AND** the response carries no `x-amz-meta-redirect-location`, `etag` or `last-modified`

#### Scenario: A redirect's target changes

- **WHEN** a browser that already followed a redirect requests the old URL again after its target changed
- **THEN** it gets a 301 to the new target

#### Scenario: A current page is requested

- **WHEN** the served folder has the page or override the router requests
- **THEN** that page is served, even if a redirect file exists for the same path

#### Scenario: A path under an old wildcard is requested

- **WHEN** a request path matched a `/*` entry of the old redirect map (for example under `/videos/`) and has no redirect file
- **THEN** the response is the normal 404

## REMOVED Requirements

### Requirement: Local publication loads redirects safely

**Reason**: Publication no longer loads redirects. The redirect build writes redirect files to their own folder.

**Migration**: KVS `r:` keys are deleted by hand after the rollback window closes. `scripts/load-redirects.mjs` is deleted.

### Requirement: Approved duplicate agency URLs retain navigation

**Reason**: The redirect generator and its merge of the intake workspace `redirects.json` are deleted.

**Migration**: These mappings are in the `/_redirect-map.json` that `www` serves, so every redirect build carries them forward. Nothing reads the workspace file afterwards.

### Requirement: Legacy agency collections reach existing civic indexes

**Reason**: The generator that derived these redirects from database counts is deleted, and wildcards go away (owner decision, 2026-11-22).

**Migration**: The exact collection and page-number entries that `www` serves are carried forward. The wildcards are dropped.

### Requirement: Database redirects target published pages

**Reason**: No redirect is built from database rows. The coverage check requires every redirect target to be a page in the target build.

**Migration**: None. `publish-from-selected-agencies` adds this requirement and archives before this change.

### Requirement: A removed URL passes when its page aged out or its list is shorter

**Reason**: "Every prior URL has an explicit disposition" and "A redirect build derives the redirect set" below cover these cases. A shorter list now redirects to the page that lists the old page's first entry.

**Migration**: None. `publish-from-selected-agencies` adds this requirement and archives before this change.

### Requirement: The redirect check reads the build's page list

**Reason**: "Every prior URL has an explicit disposition" below covers it.

**Migration**: None. `publish-from-selected-agencies` adds this requirement and archives before this change.

## ADDED Requirements

### Requirement: Redirects are files in a sibling of the build folder

Redirects SHALL be empty S3 objects in `<folder>/redirect/`, beside `<folder>/build/` and `<folder>/override/`, each at the file name the router asks for and each carrying its target in the S3 metadata header `x-amz-meta-redirect-location`.

#### Scenario: A preview host is requested

- **WHEN** `pr-58.preview.<domain>/old/` is requested and `pr-58/build/old/index.html` does not exist
- **THEN** `pr-58/redirect/old/index.html` answers with a 301 if it exists

#### Scenario: A release host is requested

- **WHEN** `<commit>.release.<domain>/old/` is requested and the release has no such page
- **THEN** that release's own redirect file answers with a 301 if it exists

### Requirement: CloudFront checks the redirect folder last

Each distribution SHALL serve redirect files through an origin group that fails over from the site bucket to a redirect origin on 403 and 404. A Lambda@Edge origin-request function SHALL change the build or override folder to the redirect folder for the redirect origin only.

#### Scenario: Request to the first origin

- **WHEN** the function runs for the first origin
- **THEN** it returns the request unchanged

#### Scenario: Request to the redirect origin

- **WHEN** the function runs for the redirect origin with `/<folder>/build/<file>` or `/<folder>/override/<file>`
- **THEN** CloudFront requests `/<folder>/redirect/<file>`

#### Scenario: No page and no redirect

- **WHEN** both requests find no file
- **THEN** the response is the normal 404 page

### Requirement: The redirect build writes only its own folder

The redirect build SHALL write only under `<folder>/redirect/` in the site bucket of its target. A preview run SHALL NOT call the production bucket. It SHALL NOT read, write or delete `<folder>/build/` or `<folder>/override/` in a bucket.

#### Scenario: Invalid redirect set

- **WHEN** the coverage check fails, a path breaks the path rules, or one old path has two different targets
- **THEN** the redirect build stops before writing any file

#### Scenario: Rerun for the same folder

- **WHEN** the redirect build runs again for a folder
- **THEN** it writes every file of the set and deletes files the set does not hold

#### Scenario: A redirect write fails

- **WHEN** a file still fails to upload or delete after its retries
- **THEN** the redirect build exits non-zero and does not write the list
- **AND** `npm run deploy -- prod` stops before promotion

#### Scenario: Promotion without redirects

- **WHEN** production promotion is asked for a release with no `<commit>/redirect/_redirect-map.json`
- **THEN** it stops before changing the `current` key

### Requirement: Every site publishes its redirect list

The redirect build SHALL write the full set as `<folder>/redirect/_redirect-map.json` after every other file, so a host serves its own list at `/_redirect-map.json`.

#### Scenario: The next redirect build

- **WHEN** a redirect build reads the redirects `www` serves
- **THEN** it reads `/_redirect-map.json` from `www`, for the first run and for every later run

### Requirement: A redirect build derives the redirect set

Each run SHALL derive the full redirect set. Nothing SHALL be committed. `npm run redirects:build -- [<commit>]` SHALL target a release; the default is the tip of `origin/main`. `npm run redirects:build:preview -- <pr-number>` SHALL target an open PR's preview. The set SHALL be the exact redirects `www` serves, pointed at current pages, plus one redirect for each `www` sitemap path whose page moved. The redirect build SHALL report every old path with no target, with the reason.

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

- **WHEN** an old page has no identifier, and exactly one target page has the same last path segment and a page type that fits the old path
- **THEN** that page is its target
- **AND** with zero or several matches, the command opens the old page in the owner's browser and asks, until a release whose pages carry identifiers is on `www`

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

The redirect build SHALL check its set before it writes. Every `www` sitemap path SHALL be a page, have one redirect to a page, be listed in `route-absences.json`, have a page row with status `aged_out`, or have one of these reasons: old video page, numbered list page with no match, old page returns 404 on `www`, record not in the target, owner answered none. The check SHALL print every failing path.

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
