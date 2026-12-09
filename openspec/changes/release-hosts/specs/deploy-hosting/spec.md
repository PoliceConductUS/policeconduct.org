## ADDED Requirements

### Requirement: Release hosts serve the exact folder

A request for `<folder>.release.<domain>` SHALL use the exact site-bucket folder named by the label, with that folder's redirects and overrides. Promotion SHALL NOT change that mapping.

#### Scenario: Production promotion

- **WHEN** `www` is switched to an earlier release
- **THEN** every release host continues serving its own folder
- **AND** each release host keeps serving its own folder's overrides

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
