## Purpose

Define how each build reaches its hosts: the production commit folder and the preview host folders, promotion through the production `current` key, exact-folder routing for preview and release hosts, overrides that stay with their folder, crawl rules for non-production hosts, and the lifetime of releases and previews.

## ADDED Requirements

### Requirement: Builds have a production commit folder or a preview host folder

The system SHALL name public production folders by full commit and public preview folders by host label. Private build artifacts SHALL remain keyed by commit. Builds SHALL write only their build-owned prefixes and record the data version they read.

#### Scenario: Folder layout

- **WHEN** a release uploads
- **THEN** site files go to `<folder>/build/`, where the folder is the commit for production or the host label for preview and build artifacts for the daily job go to `builds/<commit>/build/`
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

#### Scenario: Redeploying a commit against newer data

- **WHEN** a commit that already has a release folder is deployed again
- **THEN** the new build uploads into the same `<folder>/build/` and `builds/<commit>/build/` prefixes
- **AND** files the new build changed are replaced
- **AND** files the new build no longer produces are removed from those two prefixes only
- **AND** `release.json` is uploaded last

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

### Requirement: A rebuild never touches daily output

A build or rebuild SHALL NOT write, delete or read `<folder>/override/` or `<folder>/redirect/` in the site bucket or `builds/<commit>/data/` in the release data bucket. The daily job and the redirect build own those prefixes.

#### Scenario: A rebuild leaves daily output alone

- **WHEN** a commit whose `<commit>/override/` and `builds/<commit>/data/` hold daily job output is deployed again
- **THEN** every object under those two prefixes is unchanged
- **AND** no deploy command writes, deletes or reads them

#### Scenario: Rebuild of a release that has overrides

- **WHEN** a commit whose release has overrides is rebuilt into its folder
- **THEN** its `<commit>/override/` objects and `o:<commit>:` keys are unchanged
- **AND** each overridden page keeps the `data-data-version` of the build it was rendered from

### Requirement: Promotion moves a pointer

Production promotion SHALL check the completed release, copy its `404.html` to the bucket root, write `current` with the store ETag, and invalidate CloudFront. Preview deployment SHALL publish under its host's folder and invalidate the preview distribution without writing a selection key.

#### Scenario: Earlier release promoted

- **WHEN** an earlier complete release is promoted
- **THEN** the production `current` key names that release

#### Scenario: Preview redeployed

- **WHEN** a named preview is redeployed
- **THEN** its public build files are refreshed in the same host folder and its overrides are preserved

#### Scenario: Incomplete release or release from before the storage split

- **WHEN** promotion is asked for a release that has no `builds/<commit>/build/release.json`
- **THEN** it stops before changing the `current` key or any file

### Requirement: The router selects one folder per host

The apex and canonical host SHALL use the production `current` key when serving production content. The apex SHALL redirect to the canonical hostname when they differ. Preview and release hosts SHALL map the hostname label directly to the folder with that exact name. Terraform SHALL publish only wildcard DNS and CloudFront aliases for preview and release hosting. Folder selection for preview and release hosts SHALL use zero KVS lookups.

#### Scenario: Preview root

- **WHEN** a request arrives for `gfn.preview.<domain>/`
- **THEN** the selected folder is `gfn` in the preview bucket, and the default object is `gfn/build/index.html`
- **AND** absent or stale preview selection keys have no effect

#### Scenario: Release root

- **WHEN** a request arrives for `<folder>.release.<domain>/`
- **THEN** the selected folder is the exact label in the site bucket, and the default object is `<folder>/build/index.html`
- **AND** a shorter label does not select a longer folder name

#### Scenario: Unsafe path or unknown host

- **WHEN** the request has an invalid label, unknown host, or unsafe or reserved path
- **THEN** the router returns 404

#### Scenario: Folder-specific updates

- **WHEN** a path in the selected folder has an HTML override, or has no page and has a redirect file
- **THEN** the override or redirect belonging to that folder is used

### Requirement: Overrides stay with their release

An override SHALL serve wherever its folder is served: on the apex and canonical host while `current` names its release, and on the preview or release host whose label names its folder. Promotion SHALL NOT copy overrides between releases.

#### Scenario: New release promoted

- **WHEN** a new release is promoted
- **THEN** pages on the canonical host serve from its `build/` folder until the release API publishes overrides for it
- **AND** the previous release's overrides no longer serve on the canonical host

#### Scenario: Earlier release promoted again

- **WHEN** an earlier release is promoted again
- **THEN** its own overrides serve again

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

Production releases SHALL remain in the site bucket. Closing a PR SHALL remove only the exact public `pr-<N>/` folder (build, overrides and redirect files) and its override keys from the preview environment. The cleanup SHALL invalidate the preview distribution. Shared private commit data SHALL remain available.

#### Scenario: PR closes

- **WHEN** PR 12 closes
- **THEN** the public `pr-12/` folder and its override keys are removed
- **AND** `pr-123/`, other preview folders, private commit data and production remain untouched

#### Scenario: Cleanup retries

- **WHEN** the cleanup runs again after a partial failure
- **THEN** it removes the remaining objects and keys within that same scope
