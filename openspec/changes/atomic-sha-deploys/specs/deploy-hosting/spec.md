## Purpose

Define how each build reaches its hosts: the production commit folder and the preview host folders, promotion through the production `current` key, exact-folder routing for preview and release hosts, pages the daily job replaces in their folder, crawl rules for non-production hosts, and the lifetime of releases and previews.

## ADDED Requirements

### Requirement: Builds have a production commit folder or a preview host folder

The system SHALL name public production folders by full commit and public preview folders by host label. Private build artifacts SHALL remain keyed by commit. Builds SHALL write only their build-owned prefixes and record the data version they read. A production deploy SHALL write only a commit folder that does not exist yet; a production release folder SHALL never be written again (owner decision, 2026-12-18).

#### Scenario: Folder layout

- **WHEN** a release uploads
- **THEN** site files go to `<folder>/`, where the folder is the commit for production or the host label for preview and build artifacts for the daily job go to `builds/<commit>/build/`
- **AND** `builds/<commit>/build/release.json`, holding `commit`, `branch`, `pr` and `dataVersion`, is uploaded last as the completion marker

#### Scenario: The build uploads no data

- **WHEN** a release uploads
- **THEN** no page data, roster or alias file is uploaded to any bucket

#### Scenario: Unclean tree or other branch

- **WHEN** the working tree has uncommitted or untracked changes, or a `prod` deploy runs from a branch other than `main`
- **THEN** the deploy stops before building

#### Scenario: Release ID is the commit

- **WHEN** a commit is deployed
- **THEN** its release ID is the full 40-character commit

#### Scenario: Production never writes into an existing folder

- **WHEN** a `prod` deploy runs for a commit that already has `<commit>/` in the site bucket or `builds/<commit>/` in the release data bucket
- **THEN** the deploy stops before building, and again before uploading, and writes nothing
- **AND** newer data or a fix is published by deploying a new commit

#### Scenario: Complete production release is never written

- **WHEN** a redirect write targets a production folder whose `builds/<commit>/build/release.json` exists
- **THEN** the redirect build stops and writes nothing

#### Scenario: PR builds stay in the preview buckets

- **WHEN** a deploy runs for any environment other than `prod`
- **THEN** it uploads only to the preview site bucket and the preview release data bucket

#### Scenario: Data version recorded

- **WHEN** a release builds
- **THEN** the build reads the data version once: the `version` of the newest row in `public.data_mutation_applied`, which is the one row that no row names as `previous_version`
- **AND** every built page renders it as `data-data-version` on `<html>`, next to `data-release-id`
- **AND** `.release/source.json` and `builds/<commit>/build/release.json` record the same value as `dataVersion`

#### Scenario: Data version cannot be read

- **WHEN** `public.data_mutation_applied` is missing, has no row that no other row names as `previous_version`, or has more than one such row
- **THEN** the build stops with an error and no page is built with a fallback value

#### Scenario: Resuming an interrupted upload

- **WHEN** `npm run deploy -- <environment> --skip-build` reruns with the same build
- **THEN** the upload sends only files that differ and ends with the folder equal to that build

### Requirement: One folder holds everything a host serves

`<folder>/` SHALL hold the built pages and assets, the pages the daily job replaced and the redirect files, each at the file name the router asks for. Nothing a host serves SHALL be recorded outside that folder, except the production `current` key. Adding or removing a PR or release SHALL need no infrastructure change.

#### Scenario: One read per request

- **WHEN** a path is requested from the folder a host serves
- **THEN** CloudFront reads one file, `<folder>/<file name>`, and answers 404 when it does not exist

#### Scenario: The daily job replaces a page

- **WHEN** the daily job writes a page at a built page's file name
- **THEN** the host serves the new page
- **AND** S3 keeps the replaced page as an earlier version of the file

### Requirement: A preview redeploy replaces its folder

A preview deploy SHALL make its `pr-<N>/` folder equal to the new build plus its redirects. No deploy SHALL write, delete or read `builds/<commit>/data/` in a release data bucket.

#### Scenario: Redirects after a preview redeploy

- **WHEN** the upload of a preview redeploy removed the folder's redirect files
- **THEN** the same deploy writes the redirect set again before it publishes

### Requirement: Promotion moves a pointer

Production promotion SHALL check the completed release, copy its `404.html` to the bucket root, write `current` with the store ETag, and invalidate CloudFront. Preview deployment SHALL publish under its host's folder and invalidate the preview distribution without writing a selection key.

#### Scenario: Earlier release promoted

- **WHEN** an earlier complete release is promoted
- **THEN** the production `current` key names that release

#### Scenario: Preview redeployed

- **WHEN** a named preview is redeployed
- **THEN** its host folder equals the new build and its redirects

#### Scenario: Incomplete release or release from before the storage split

- **WHEN** promotion is asked for a release that has no `builds/<commit>/build/release.json`
- **THEN** it stops before changing the `current` key or any file

### Requirement: The router selects one folder per host

The apex and canonical host SHALL use the production `current` key when serving production content. The apex SHALL redirect to the canonical hostname when they differ. Preview and release hosts SHALL map the hostname label directly to the folder with that exact name. Terraform SHALL publish only wildcard DNS and CloudFront aliases for preview and release hosting. Folder selection for preview and release hosts SHALL use zero KVS lookups.

#### Scenario: Preview root

- **WHEN** a request arrives for `gfn.preview.<domain>/`
- **THEN** the selected folder is `gfn` in the preview bucket, and the default object is `gfn/index.html`
- **AND** absent or stale preview selection keys have no effect

#### Scenario: Release root

- **WHEN** a request arrives for `<folder>.release.<domain>/`
- **THEN** the selected folder is the exact label in the site bucket, and the default object is `<folder>/index.html`
- **AND** a shorter label does not select a longer folder name

#### Scenario: Unsafe path or unknown host

- **WHEN** the request has an invalid label, unknown host, or unsafe or reserved path
- **THEN** the router returns 404

### Requirement: Replaced pages stay with their release

A page the daily job replaced SHALL serve wherever its folder is served: on the apex and canonical host while `current` names its release, and on the release host whose label names its folder. Promotion SHALL NOT copy pages between releases.

#### Scenario: New release promoted

- **WHEN** a new release is promoted
- **THEN** pages on the canonical host are that release's built pages until the daily job replaces them

#### Scenario: Earlier release promoted again

- **WHEN** an earlier release is promoted again
- **THEN** its own replaced pages serve again

### Requirement: Non-production hosts are not indexed

The system SHALL send `X-Robots-Tag: noindex, nofollow` on every preview distribution response except `/api/*` and SHALL answer `/robots.txt` with deny-all on every named preview and release host.

#### Scenario: Preview distribution response

- **WHEN** a page, a redirect or a 404 is served by the preview distribution
- **THEN** it carries `X-Robots-Tag: noindex, nofollow`

#### Scenario: robots.txt on a non-production host

- **WHEN** `/robots.txt` is requested on a named preview or release host
- **THEN** the router returns a deny-all `robots.txt`

#### Scenario: Production host

- **WHEN** a response is served for the canonical host
- **THEN** it carries no `noindex` directive

### Requirement: Releases are kept and previews end with their PR

Production releases SHALL remain in the site bucket. Closing a PR SHALL remove only the exact public `pr-<N>/` folder from the preview environment. The cleanup SHALL invalidate the preview distribution. Shared private commit data SHALL remain available.

#### Scenario: PR closes

- **WHEN** PR 12 closes
- **THEN** the public `pr-12/` folder is removed and nothing it served remains
- **AND** `pr-123/`, other preview folders, private commit data and production remain untouched

#### Scenario: Cleanup retries

- **WHEN** the cleanup runs again after a partial failure
- **THEN** it removes the remaining objects in that folder
