## MODIFIED Requirements

### Requirement: Builds have a production commit folder or a preview host folder

The system SHALL name public production folders by full commit and public preview folders by host label. Each folder SHALL hold its own completion marker, `release.json`. Builds SHALL write only their build-owned prefixes and record the data version they read. A production deploy SHALL write only a commit folder that does not exist yet (owner decision, 2026-12-18).

#### Scenario: Folder layout

- **WHEN** a release uploads
- **THEN** site files go to `<folder>/`, where the folder is the commit for production or the host label for preview and nothing is uploaded outside that folder
- **AND** `<folder>/release.json`, holding `commit`, `branch`, `pr` and `dataVersion`, is uploaded last as the completion marker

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

- **WHEN** a `prod` deploy runs for a commit that already has `<commit>/` in the site bucket
- **THEN** the deploy stops before building, and again before uploading, and writes nothing
- **AND** a deploy publishes newer data or a fix as a new commit

#### Scenario: PR builds stay in the preview buckets

- **WHEN** a deploy runs for any environment other than `prod`
- **THEN** it uploads only to the preview site bucket

#### Scenario: Data version recorded

- **WHEN** a release builds
- **THEN** the build reads the data version once: the `version` of the newest row in `public.data_mutation_applied`, which is the one row that no row names as `previous_version`
- **AND** every built page renders it as `data-data-version` on `<html>`, next to `data-release-id`
- **AND** `.release/source.json` and `<folder>/release.json` record the same value as `dataVersion`

#### Scenario: Data version cannot be read

- **WHEN** `public.data_mutation_applied` is missing, has no row that no other row names as `previous_version`, or has more than one such row
- **THEN** the build stops with an error and no page is built with a fallback value

#### Scenario: Resuming an interrupted upload

- **WHEN** `npm run deploy -- <environment> --skip-build` reruns with the same build
- **THEN** the upload sends only files that differ and ends with the folder equal to that build

### Requirement: A preview redeploy replaces its folder

A preview deploy SHALL make its `pr-<N>/` folder equal to the new build plus its redirects. No deploy SHALL write, delete or read the daily search job's files.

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

- **WHEN** promotion is asked for a release whose folder has no `release.json`
- **THEN** it stops before changing the `current` key or any file

### Requirement: Releases are kept and previews end with their PR

Production releases SHALL remain in the site bucket. Closing a PR SHALL remove only the exact public `pr-<N>/` folder from the preview environment. The cleanup SHALL invalidate the preview distribution. The daily search job's files SHALL remain untouched.

#### Scenario: PR closes

- **WHEN** PR 12 closes
- **THEN** the public `pr-12/` folder is removed and nothing it served remains
- **AND** `pr-123/`, other preview folders, the daily search job's files and production remain untouched

#### Scenario: Cleanup retries

- **WHEN** the cleanup runs again after a partial failure
- **THEN** it removes the remaining objects in that folder

## ADDED Requirements

### Requirement: Release files live in two buckets per environment

The system SHALL keep everything a deploy writes in the site bucket of its environment: `policeconduct-site-<account>` for production and `policeconduct-preview-<account>` for preview. The daily search job's private files SHALL live in the intake workspace bucket under the `production/` or `preview/` prefix. No separate release data bucket SHALL exist.

#### Scenario: Buckets after the change

- **WHEN** Terraform for `infrastructure/bootstrap-policeconduct` has been applied
- **THEN** `policeconduct-prod-release-<account>` and `policeconduct-preview-release-<account>` do not exist
- **AND** no Terraform resource, output, script, Lambda setting or GitHub variable names a release data bucket

#### Scenario: Earlier production releases stay promotable

- **WHEN** the change is applied
- **THEN** each production release folder that had `builds/<commit>/build/release.json` holds the same file as `<commit>/release.json`

#### Scenario: The forms API recognises a production release

- **WHEN** the production forms API receives a submission with a `releaseId`
- **THEN** it looks for `<releaseId>/release.json` in the production site bucket
- **AND** the result is only logged: every submission is saved

#### Scenario: The forms API recognises a preview release

- **WHEN** the preview forms API receives a submission with a `releaseId` from host `<label>.preview.policeconduct.org`
- **THEN** it reads `<label>/release.json` in the preview site bucket and compares its `commit` with the `releaseId`
- **AND** the result is only logged: every submission is saved
