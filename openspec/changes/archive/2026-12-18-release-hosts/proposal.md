> **Host-routing authority.** [Deployment folder routing](../../../docs/deployment-folder-routing.md) (the routing doc) governs hostname-to-folder mapping, preview layout, cleanup and the cutover. This proposal follows it. Production alone uses `current`. Preview and release hosts use exact folders.

## Why

A release can only be seen while it is promoted to `www`. Nobody can open an earlier release, or link to the exact build that was live on a given day. Bare `preview.policeconduct.org` served a copy of the latest production release, which blurs the rule that a preview is a named host. The owner asked for a host per release folder (owner decisions, `.egm-reviews/owner-decisions-round1.md`, 'Terms' and 'Release hosts (owner, 2026-11-19)').

## What Changes

**Release hosts**

- From: a release folder in the production site bucket is reachable only while `current` names it.
- To: `<folder>.release.policeconduct.org` serves the site-bucket folder with that exact label. A shortened commit SHA selects only a folder with that exact label (routing doc line 20). A missing folder returns the shared 404. Promotion does not change what a release host serves.
- Impact: non-breaking. New hosts on the production distribution.

**Bare hosts**

- From: bare `preview.policeconduct.org` served the release named by `current:main`. Bare `release.policeconduct.org` did not resolve.
- To: neither name has a DNS record or a distribution alias, and the router answers both with 404 (routing doc lines 22 and 47).
- Impact: breaking for anyone who used bare `preview.` to see the latest production release. `www` serves the same release.

**No production copy on the preview host**

- From: a production deploy also uploaded the release to the preview buckets and moved `current:main` in the preview store.
- To: a production deploy writes only production resources. The old copies and keys stay while rollback remains an option, and the routing doc's retirement step removes them (line 57).
- Impact: production deploys no longer need `_PREVIEW` outputs.

**Forms API origins**

- From: both forms API Lambdas accept the apex, `www` and `pr-<N>.preview` origins. A form on a release host is refused.
- To: the production forms API accepts only the apex, `www` and `<folder>.release.policeconduct.org`. The preview forms API accepts only `<folder>.preview.policeconduct.org`. `<folder>` is one label as the router accepts it. Each Lambda takes its environment from a new `FORMS_ORIGIN_ENVIRONMENT` setting and fails every request when it is missing or unknown.
- Impact: release hosts can submit forms. Preview pages and production pages are unaffected, because each distribution sends `/api/*` to its own Lambda.

**Analytics and Sentry on release hosts**

- From: Google Analytics already loads only on the apex and `www`. Sentry starts on every host.
- To: on `<folder>.release.policeconduct.org`, decided by the page host in the browser, Sentry does not start and Google Analytics stays off. "Report a site issue" opens `/about/contact/` there. This applies to releases built after this change; older release folders still start Sentry on their release host (accepted by the owner).
- Impact: no browser error reports from release hosts built after this change.

**Certificate and DNS**

- From: the production certificate lists the apex, `www` and the preview wildcard.
- To: it lists the apex, `www` and `*.release.<domain>`, and no preview name. It is replaced create-before-destroy. Route 53 gets `A` and `AAAA` alias records for `*.release.<domain>`, pointing at the production distribution.
- Impact: one certificate replacement; the live site keeps a valid certificate.

Crawling rules do not change: the router answers `/robots.txt` with deny-all on every host except the apex and `www`. Slugs do not change. No approval gate is added.

## Capabilities

### New Capabilities

None. `deploy-hosting` is introduced by `atomic-sha-deploys`, which is below this change in the stack. Its requirements already describe exact-folder routing for preview and release hosts.

### Modified Capabilities

- `deploy-hosting`: adds release hosts that serve the exact folder, per-environment forms API origins, analytics and Sentry off on release hosts, and the release-host certificate and DNS.

## Impact

- `infrastructure/bootstrap-policeconduct/functions/router.js`: exact-folder routing for preview and release hosts; bare hosts 404.
- `infrastructure/bootstrap-policeconduct/main.tf`: the release wildcard in the production aliases, certificate SANs and validation domains; the release DNS records; no bare preview record or alias; `FORMS_ORIGIN_ENVIRONMENT` on both forms API Lambdas.
- `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs`: per-environment origin rules.
- `infrastructure/bootstrap-policeconduct/scripts/deploy-forms-api.sh` and `scripts/deploy-forms-api.test.mjs`: refuse to publish code to a Lambda whose `FORMS_ORIGIN_ENVIRONMENT` is missing or wrong.
- `sentry.client.config.ts`, new `src/lib/client/release-host.js`: Sentry off on release hosts.
- `scripts/upload-release.sh`, `scripts/deploy.sh`: no preview mirror.
- `package.json` (`test:client`): runs the new unit test.
- Tests: `scripts/cloudfront-router.test.mjs`, `scripts/deploy-release-guard.test.mjs`, `scripts/load-redirects.test.mjs`, `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.test.mjs`, new `scripts/release-host.test.mjs`, `tests/e2e/analytics.spec.mjs`, `tests/e2e/forms-submit.spec.mjs`, new `tests/e2e/helpers/forward-host.mjs`.
- Docs: `infrastructure/bootstrap-policeconduct/functions/EGM.md`, `infrastructure/bootstrap-policeconduct/EGM.md`, `infrastructure/bootstrap-policeconduct/lambdas/forms-api/EGM.md`, `infrastructure/bootstrap-policeconduct/scripts/EGM.md`, `scripts/EGM.md`, `src/lib/client/EGM.md`, `src/layouts/EGM.md`, `README.md` deploy section.
- Other changes: `openspec/changes/atomic-sha-deploys/` and `openspec/changes/publish-release-news/` text that described the `current:main` mirror, `release:` keys or a bare-host redirect.
- Operations: the routing doc's cutover (step 5), run by the owner from the release checkout after merge.
- No database, slug, or page change.
