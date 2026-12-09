## MODIFIED Requirements

### Requirement: The router serves the promoted release per host

The apex and canonical host SHALL use the production `current` key when serving production content. The apex SHALL redirect to the canonical hostname when they differ. The preview and release distributions SHALL map wildcard hostname labels directly to exact S3 folder names. Terraform SHALL publish only wildcard DNS and CloudFront aliases for preview and release hosting. Folder selection for preview and release hosts SHALL use zero KVS lookups.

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

- **WHEN** a route in a selected folder has a redirect or an HTML override
- **THEN** it uses the redirect or override belonging to that folder

### Requirement: Overrides stay with their release

An override SHALL serve wherever its release is served: on a host whose pointer names the release, and on that release's release host. Promotion SHALL NOT copy overrides between releases.

#### Scenario: New release promoted

- **WHEN** a new release is promoted
- **THEN** pages on the canonical host serve from its `build/` folder until the release API publishes overrides for it
- **AND** the previous release's overrides no longer serve on the canonical host

#### Scenario: Earlier release promoted again

- **WHEN** an earlier release is promoted again
- **THEN** its own overrides serve again

### Requirement: Releases are kept and previews end with their PR

Production releases SHALL remain in the site bucket. Closing a PR SHALL remove only the exact public `pr-<N>/` folder and its redirect and override keys from the preview environment. The cleanup SHALL invalidate the preview distribution. Shared private commit data SHALL remain available.

#### Scenario: PR closes

- **WHEN** PR 12 closes
- **THEN** the public `pr-12/` folder and its redirect and override keys are removed
- **AND** `pr-123/`, other preview folders, private commit data and production remain untouched

#### Scenario: Cleanup retries

- **WHEN** the cleanup runs again after a partial failure
- **THEN** it removes the remaining objects and keys within that same scope

## ADDED Requirements

### Requirement: Release hosts serve the exact folder

A request for `<folder>.release.<domain>` SHALL use the exact site-bucket folder named by the label. Promotion SHALL not change that mapping.

#### Scenario: Production promotion

- **WHEN** `www` is switched to an earlier release
- **THEN** every release host continues serving its own folder

### Requirement: Each forms API accepts only its own environment's origins

The separate forms-origin change SHALL restrict HTTPS origins by environment as specified in the scenarios below. Each Lambda SHALL use `FORMS_ORIGIN_ENVIRONMENT` and fail closed when it is missing or invalid.

#### Scenario: Release host submits to the production forms API

- **WHEN** the production forms API receives a request with `Origin: https://<commit>.release.policeconduct.org`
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

- **WHEN** the preview forms API receives a `POST` or `OPTIONS` request with an origin whose host is `policeconduct.org`, `www.policeconduct.org`, or `<commit>.release.policeconduct.org`
- **THEN** it returns 403 `Origin not allowed.` with no CORS headers

#### Scenario: Bare and look-alike hosts

- **WHEN** either forms API receives an origin whose host is `release.policeconduct.org`, `preview.policeconduct.org`, `a.b.release.policeconduct.org`, `abc1234.release.policeconduct.org.evil.example`, or `pr-1.preview.policeconduct.org.evil.example`, or whose scheme is `http`
- **THEN** it returns 403 for `POST` and `OPTIONS`

#### Scenario: Missing environment setting

- **WHEN** `FORMS_ORIGIN_ENVIRONMENT` is unset or holds a value other than `production` or `preview`
- **THEN** the handler throws `Missing or unknown FORMS_ORIGIN_ENVIRONMENT` and allows no origin

### Requirement: Analytics and Sentry are off on release hosts

On a page whose host ends with `.release.policeconduct.org`, served from a release built from a commit that contains this change, the browser SHALL NOT load Google Analytics, SHALL NOT send any analytics event, SHALL NOT call `Sentry.init`, and SHALL NOT set `window.__IPC_SENTRY_FEEDBACK__`. The choice SHALL be made from the page host at runtime. The apex, `www`, preview hosts and local builds SHALL keep their current analytics and Sentry behavior.

#### Scenario: Analytics on a release host

- **WHEN** a page loads on `https://<commit>.release.policeconduct.org`
- **THEN** no request goes to `www.googletagmanager.com`
- **AND** `window.__IPC_ANALYTICS__.track` pushes no command to `window.dataLayer`

#### Scenario: Sentry on a release host

- **WHEN** a page loads on `https://<commit>.release.policeconduct.org`, or a form error on that page calls `Sentry.captureException`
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
