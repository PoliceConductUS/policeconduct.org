# deploy-hosting Specification

## Purpose

How each build is stored and served: every production commit and every pull-request preview gets its own S3 folder holding its pages and redirects, each host serves exactly one folder, `www` is switched between releases by moving a pointer, and each forms API accepts only its own environment's origins.

## Requirements

### Requirement: Release hosts serve the exact folder

A request for `<folder>.release.<domain>` SHALL use the exact site-bucket folder named by the label, with that folder's pages and redirects. Promotion SHALL NOT change that mapping.

#### Scenario: Production promotion

- **WHEN** `www` is switched to an earlier release
- **THEN** every release host continues serving its own folder
- **AND** each release host keeps serving its own folder's pages

### Requirement: Each forms API accepts only its own environment's origins

Each forms API SHALL accept only HTTPS origins of the distribution that sends it `/api/*`: the production forms API the apex, `www` and `<folder>.release.policeconduct.org`; the preview forms API `<folder>.preview.policeconduct.org`. `<folder>` SHALL be one label as the router accepts it. Each Lambda SHALL read its environment from `FORMS_ORIGIN_ENVIRONMENT` and fail every request when it is missing or invalid.

#### Scenario: Release host submits to the production forms API

- **WHEN** the production forms API receives a request with `Origin: https://<folder>.release.policeconduct.org`
- **THEN** the origin is allowed and the response carries CORS headers for that origin

#### Scenario: Apex and www on the production forms API

- **WHEN** the production forms API receives a request with `Origin: https://policeconduct.org` or `Origin: https://www.policeconduct.org`
- **THEN** the origin is allowed

#### Scenario: Preview origin on the production forms API

- **WHEN** the production forms API receives a `POST` or `OPTIONS` request with `Origin: https://pr-42.preview.policeconduct.org`
- **THEN** it returns 403 `Origin not allowed.` with no CORS headers

#### Scenario: Preview origin on the preview forms API

- **WHEN** the preview forms API receives a request with `Origin: https://pr-42.preview.policeconduct.org`
- **THEN** the origin is allowed

#### Scenario: Production or release origin on the preview forms API

- **WHEN** the preview forms API receives a `POST` or `OPTIONS` request with an origin whose host is `policeconduct.org`, `www.policeconduct.org`, or `<folder>.release.policeconduct.org`
- **THEN** it returns 403 `Origin not allowed.` with no CORS headers

#### Scenario: Bare and look-alike hosts

- **WHEN** either forms API receives an origin whose host is `release.policeconduct.org`, `preview.policeconduct.org`, `a.b.release.policeconduct.org`, `abc1234.release.policeconduct.org.evil.example`, or `pr-1.preview.policeconduct.org.evil.example`, or whose scheme is `http`
- **THEN** it returns 403 for `POST` and `OPTIONS`

#### Scenario: Missing environment setting

- **WHEN** `FORMS_ORIGIN_ENVIRONMENT` is unset or holds a value other than `production` or `preview`
- **THEN** the handler throws `Missing or unknown FORMS_ORIGIN_ENVIRONMENT` on every request and allows no origin

### Requirement: Analytics and Sentry are off on release hosts

On a page whose host is `<folder>.release.policeconduct.org`, served from a release built from a commit that contains this change, the browser SHALL NOT load Google Analytics, SHALL NOT send any analytics event, SHALL NOT call `Sentry.init`, and SHALL NOT set `window.__IPC_SENTRY_FEEDBACK__`. The choice SHALL be made from the page host at runtime. The apex, `www`, preview hosts and local builds SHALL keep their current analytics and Sentry behavior.

#### Scenario: Analytics on a release host

- **WHEN** a page loads on `https://<folder>.release.policeconduct.org`
- **THEN** no request goes to `www.googletagmanager.com`
- **AND** `window.__IPC_ANALYTICS__.track` pushes no command to `window.dataLayer`

#### Scenario: Sentry on a release host

- **WHEN** a page loads on `https://<folder>.release.policeconduct.org`, or a form error on that page calls `Sentry.captureException`
- **THEN** no request goes to the Sentry ingest host
- **AND** `window.__IPC_SENTRY_FEEDBACK__` is undefined

#### Scenario: Report a site issue on a release host

- **WHEN** a visitor clicks "Report a site issue" on a release host
- **THEN** the browser opens `/about/contact/` on that host

#### Scenario: Sentry on www

- **WHEN** a page loads on `https://www.policeconduct.org`
- **THEN** `Sentry.init` runs and `window.__IPC_SENTRY_FEEDBACK__` is set, as before

### Requirement: Release hosts have a certificate and DNS

The production certificate and distribution SHALL include `*.release.<domain>`. Route 53 SHALL hold `A` and `AAAA` alias records for that wildcard that point at the production distribution. A change to the production certificate's names SHALL replace it create-before-destroy. The production certificate SHALL list no preview name.

#### Scenario: Certificate replacement

- **WHEN** Terraform applies the new certificate names
- **THEN** the new certificate is issued and attached to the production distribution before the old certificate is deleted

#### Scenario: Release host resolves

- **WHEN** a client resolves `<folder>.release.<domain>`
- **THEN** the name resolves to the production distribution and TLS succeeds with the production certificate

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

Production releases SHALL remain in the site bucket. Closing a PR SHALL remove only the exact public `pr-<N>/` folder from the preview environment. The cleanup SHALL invalidate the preview distribution. The daily search job's files SHALL remain untouched.

#### Scenario: PR closes

- **WHEN** PR 12 closes
- **THEN** the public `pr-12/` folder is removed and nothing it served remains
- **AND** `pr-123/`, other preview folders, the daily search job's files and production remain untouched

#### Scenario: Cleanup retries

- **WHEN** the cleanup runs again after a partial failure
- **THEN** it removes the remaining objects in that folder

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
