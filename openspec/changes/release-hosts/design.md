> **Host-routing authority.** [Deployment folder routing](../../../docs/deployment-folder-routing.md) (the routing doc) governs hostname-to-folder mapping, preview layout, cleanup and the cutover. This design follows it. Production alone uses `current`. Preview and release hosts use exact folders.

## Context

The deploy model this change builds on is described in `openspec/changes/atomic-sha-deploys/design.md` ("Current deploy model") and in the routing doc. The parts that matter here:

- Two CloudFront distributions run the same router source, `infrastructure/bootstrap-policeconduct/functions/router.js`, rendered by `local.shared_router_code` in `main.tf`.
  - `aws_cloudfront_distribution.site` (production) serves the production site bucket, with the certificate `aws_acm_certificate.site` and the KVS `aws_cloudfront_key_value_store.site_redirects`.
  - `aws_cloudfront_distribution.preview` serves the preview bucket, with its own certificate (`preview-entrypoints.tf`), the function `preview_router` and the KVS `preview_redirects`.
- The router selects a folder per host. The apex and `www` read the production `current` key. `<folder>.preview.<apex>` and `<folder>.release.<apex>` use the leftmost label as the folder, with zero KVS reads (routing doc, "Host contract"). Folder labels contain 1 to 63 lowercase letters, digits and internal hyphens. The router lowercases the hostname. Bare `preview.<apex>` and `release.<apex>` return 404.
- Before folder selection, the router answers `/robots.txt` with deny-all on every host except the apex and `www`.
- `scripts/deploy.sh prod` builds on `main`, then `scripts/upload-release.sh` uploads to `<release-id>/` in the production buckets, and `scripts/promote.sh` moves `current`. A preview deploy uploads to `<label>/` in the preview buckets.
- The release ID is the full 40-character commit (`scripts/build-release.mjs`).
- Terms: KVS = CloudFront KeyValueStore. `EGM.md` = the documentation file in each folder; its `[file:text]` citations quote the code they describe. Owner decisions are in `.egm-reviews/owner-decisions-round1.md`.

## Goals / Non-Goals

**Goals:**

- Serve each production release folder at `<folder>.release.<domain>`.
- Keep the bare `preview.` and `release.` names unpublished: no DNS record and no alias.
- Keep production deploys to production resources only.
- Accept form submissions from release hosts on the production forms API, and split the allowed origins between the production and preview forms APIs.
- Turn off analytics and Sentry on release hosts.
- Keep production certificate changes safe for the live site.

**Non-Goals:**

- Short-SHA resolution, a release lookup index or a per-release withdrawal control (routing doc, "Alternatives considered" and "Risks and mitigations").
- Changing the preview certificate or the preview viewer-response function.
- Slug changes or redirect maps for slugs.
- Any approval gate.

## Decisions

### 1. Release hosts are aliases of the production distribution

Every release folder, its redirects and its `o:` override markers live in the production site bucket and the production KVS. The production distribution is the only one that can serve them, so its aliases become the apex, `www` and `*.release.<domain>`.

Caching stays correct across hosts. The viewer-request function rewrites the URI to `/<folder>/build/<path>` (or `/override/`) before the cache lookup, so the cache key holds the folder. `www` and a release host share cached objects only when they serve the same folder, which is the same content. Responses the function generates (301, 404, robots) are not cached.

Alternative: a third distribution for release hosts. Rejected: it would need its own copy of the bucket policy, KVS, certificate and function.

### 2. Router: exact folders

The routing doc's host contract is implemented in `router.js` (commits 213f399 and b857104). A release host serves the exact site-bucket folder named by its label: a shortened commit SHA selects only a folder with that exact label (routing doc line 20). Promotion changes `current` only, so it never changes what a release host serves. A missing folder reaches the distribution's shared 404 handling. A folder label does not bypass the request filters.

The earlier design of this change resolved short SHAs through `release:<prefix>` keys and redirected both bare hosts to `www`. The routing doc replaced both: a short-SHA index "would need collision handling, backfills and a withdrawal process" (line 37), and Terraform publishes no record or alias for the bare preview name (line 47).

### 3. Production deploys write only production resources

A production deploy resolves only `S3_BUCKET`, `RELEASE_DATA_BUCKET`, `KVS_ARN` and `CLOUDFRONT_DIST_ID`, uploads to the production buckets and moves `current`. It no longer copies the release to the preview buckets or moves `current:main` in the preview store. The deploy tests run production deploys with no `_PREVIEW` names set and assert that no call names a preview resource.

The copies earlier production deploys left in the preview buckets, and the old preview keys, stay while rollback remains an option. The routing doc's retirement step removes them (line 57).

### 4. Forms API origins per environment

The owner's rule (`.egm-reviews/owner-decisions-round1.md`, 'Release hosts (owner, 2026-11-19)'): the production forms API accepts only the apex, `www` and `*.release.policeconduct.org` origins. The preview forms API accepts only `*.preview.policeconduct.org` origins. The routing doc scopes forms out of the routing work (line 9). The owner ruled on 2026-12-09 that this change carries the forms-origin rule.

Before this change both Lambdas ran the same `lambdas/forms-api/index.mjs`, and `isAllowedOrigin` accepted the same set in both: `https` with host `policeconduct.org`, `www.policeconduct.org` or `pr-<digits>.preview.policeconduct.org`. A release host is an alias of the production distribution, whose `/api/*` behavior goes to `forms_api_prod`, so a form on a release host got 403.

Change:

- `main.tf` adds `FORMS_ORIGIN_ENVIRONMENT = "production"` to `aws_lambda_function.forms_api_prod` and `FORMS_ORIGIN_ENVIRONMENT = "preview"` to `aws_lambda_function.forms_api_preview`.
- `isAllowedOrigin` reads `FORMS_ORIGIN_ENVIRONMENT` on each call, before it looks at the origin, so tests can set it per test and a misconfigured Lambda fails every request. It keeps the `https`-only rule and the hostname lower-casing:
  - `production`: host is `policeconduct.org`, `www.policeconduct.org`, or `<folder>.release.policeconduct.org`;
  - `preview`: host is `<folder>.preview.policeconduct.org`;
  - `<folder>` is one label as the router accepts it: `[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?`.
- A missing or other value throws `Missing or unknown FORMS_ORIGIN_ENVIRONMENT`. There is no default rule set.
- `deploy-forms-api.sh`, which publishes code outside Terraform, stops before any `publish-version` when a Lambda's `FORMS_ORIGIN_ENVIRONMENT` differs from `production` (prod) or `preview` (preview).

Both patterns are anchored, so `x.release.policeconduct.org.evil.example` and `a.b.release.policeconduct.org` match neither. The bare hosts match neither.

What changes for visitors:

- Release hosts can submit forms to the production forms API. The email confirmation link uses the request origin (`${origin}/verify/`), so a visitor who submits on a release host gets a link back to that release host.
- The production forms API stops accepting preview origins. Preview pages never call it: the preview distribution sends `/api/*` to `forms_api_preview`.
- The preview forms API stops accepting the apex and `www`. Production pages never call it.
- The preview forms API accepts every named preview host, not only `pr-<N>`, matching the hosts the router serves.

Alternative: one shared allow-list in both Lambdas with the release names added. Rejected: a shared list lets a preview page write to production storage, and the owner set separate origin sets.

Alternative: reuse `SENTRY_ENVIRONMENT`. Rejected: it would tie a security rule to a telemetry label.

### 5. Analytics and Sentry are off on release hosts

The owner's rule (`.egm-reviews/owner-decisions-round1.md`, 'Release hosts (owner, 2026-11-19)'): analytics and Sentry are off on release hosts, decided by the host name at runtime in the browser. Release hosts serve the production build, so the build cannot tell them apart from `www`. This covers browser Sentry only. The production forms Lambda keeps its server-side Sentry for every origin it accepts. The rule applies to releases built from a commit that contains this change; older release folders keep their old `sentry.client.config.ts` (see Risks).

Analytics: `src/lib/client/analytics.js` loads Google Analytics only when `isProduction()` is true, which requires `https:` and a host of exactly `policeconduct.org` or `www.policeconduct.org`. A release host fails that check, so no code change is needed. An e2e test pins it.

Sentry: `sentry.client.config.ts` imports `isReleaseHost` from `src/lib/client/release-host.js`. When `isReleaseHost(window.location.hostname)` is true, it skips `Sentry.init`, the replay loader and the `window.__IPC_SENTRY_FEEDBACK__` assignment. Every other host keeps today's behavior, including `www`, the apex, previews and local builds. `isReleaseHost` uses the same one-label rule as the router and the forms API.

The "Report a site issue" links in `SiteLayout.astro` already fall back: when `window.__IPC_SENTRY_FEEDBACK__` is missing, the click handler does not call `preventDefault`, and the link opens its `href`, `/about/contact/`. The forms client calls `Sentry.captureException`; with no `Sentry.init` the SDK has no client and sends nothing.

### 6. Certificate, DNS and Terraform apply (`main.tf`)

- `release_wildcard_domain = "*.release.${var.domain_name}"` is appended to `certificate_san_names`, and through it to `distribution_aliases` and `acm_validation_domains`. Terraform publishes the wildcard only (routing doc line 22).
- `aws_acm_certificate.site` must be replaced to change its SANs. It has `create_before_destroy = true`, so Terraform creates and validates the new certificate, moves the production distribution to it, and only then deletes the old one. The production certificate lists no preview name.
- `aws_route53_record.release_wildcard`, `for_each = toset(["A", "AAAA"])`, `allow_overwrite = false`, aliases `*.release.<domain>` to `aws_cloudfront_distribution.site`.
- The bare preview's Route 53 records and distribution alias are removed (routing doc line 47). The preview distribution keeps its wildcard and existing certificate.
- The apex and `www` validation records keep their values, because ACM derives them from the domain name and the account. Terraform may still plan to replace them, because their `name` and `records` come from the replaced certificate. If the read-only plan shows them as replace, they are approved destroys.

The owner applies from the release checkout with the stack's wrapper, `bash infrastructure/bootstrap-policeconduct/scripts/apply.sh`, which refuses a plan that destroys or replaces a resource not named in `TERRAFORM_APPROVED_DESTROYS`. For the resources of this change, the expected plan:

- replace `aws_acm_certificate.site` and `aws_acm_certificate_validation.site` (create before destroy);
- create three DNS records: `aws_route53_record.acm_validation["*.release.policeconduct.org"]` and `aws_route53_record.release_wildcard["A"]` and `["AAAA"]`;
- destroy the bare preview's records (`aws_route53_record.preview_root`);
- possibly replace the apex and `www` validation records;
- update in place `aws_cloudfront_distribution.site` (aliases and certificate ARN), `aws_cloudfront_distribution.preview` (aliases), `aws_cloudfront_function.index_rewrite` and `aws_cloudfront_function.preview_router` (router code);
- update in place `aws_lambda_function.forms_api_prod` and `aws_lambda_function.forms_api_preview` (`FORMS_ORIGIN_ENVIRONMENT` and the new code hash).

Any other destroy or replace from this change means an input is wrong. The wrapper stops, and the operator does not widen the list to get past it.

## Risks / Trade-offs

- [A wildcard release host can expose any valid folder with public build objects, including older builds and builds still uploading] → Inventory existing site-bucket folders before enabling the wildcard, and keep private or unpublished artifacts outside served prefixes (routing doc, "Risks and mitigations"). This design adds no per-release withdrawal control.
- [A missing page on a release host shows the current release's `404.html`] → Known limitation. The production distribution's error page is the single `/404.html` at the bucket root, which `promote.sh` copies from the promoted release. On an older release host the 404 page may show without its styles.
- [The certificate replacement fails validation] → `create_before_destroy` keeps the old certificate on the production distribution until the new one is issued, so TLS on the apex and `www` is unchanged. Fix validation and rerun the apply.
- [Release folders built before this change start Sentry on their release host] → Known exception, accepted by the owner (`.egm-reviews/owner-decisions-round1.md`, 'Round 2 answers (owner, 2026-11-22)'). Releases built after this change do not.
- [Errors on release hosts are not reported] → Accepted by the owner. A visitor can still use "Report a site issue", which opens `/about/contact/`.
- [The forms API code reaches a Lambda without `FORMS_ORIGIN_ENVIRONMENT`] → Through Terraform, the variable and the code ship in the same apply. Through `deploy-forms-api.sh`, the settings check requires the variable and stops before publishing code. If code ever runs without it, it throws on every request instead of accepting the wrong origins.

## Migration Plan

The cutover is the routing doc's step 5 (lines 51-57). The owner runs it from the release checkout after merge. verify.md, "Owner steps", lists the commands in order. In short:

1. Inventory the public site-bucket folders before enabling release wildcard DNS.
2. Pause preview publishers and PR-close cleanup. Capture the old preview keys and stage the migrated folders and override keys.
3. Follow `openspec/changes/atomic-sha-deploys/plan.md`, "Redirect cutover": forms functions and certificate, production deploy, then the full apply (Decision 6). Invalidate both distributions.
4. Check: apex, `www`, `gfn.preview.policeconduct.org`, DNS absence for the bare preview and release names, a redirect on `www`, a migrated override, valid and missing release labels. Forms: an `OPTIONS` request to `https://www.policeconduct.org/api/forms/submit` with `Origin: https://<folder>.release.policeconduct.org` returns 204, and with `Origin: https://pr-<N>.preview.policeconduct.org` returns 403; the same request to `https://pr-<N>.preview.policeconduct.org/api/forms/submit` returns 204 for its own origin and 403 for `https://www.policeconduct.org`. A release-host page of a release built after merge loads no Google tag and makes no Sentry request.
5. Resume preview publishing and cleanup.

Rollback follows the routing doc (line 56): keep writers paused, restore the prior preview function, deploy scripts and PR-close cleanup together, and remove the release wildcard aliases and restore the previous site certificate with Terraform if needed. Reverting also restores the shared forms origin list.

## Open Questions

None.
