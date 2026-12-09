> **Superseding host-routing decision.** [Deployment folder routing](../../../docs/deployment-folder-routing.md) (the routing doc) defines hostname-to-folder mapping, preview layout and cleanup. Production alone uses `current`. Preview and release hosts use exact folders. Tasks it replaces are marked **Removed** with the routing doc line that replaces them. The owner ruled on 2026-12-09 that the forms-origin and analytics/Sentry work stays in this change.

## 1. Router

- [x] 1.1 **Removed.** Short-SHA resolution and the bare-host 301 are replaced by exact folder labels (routing doc line 20: "A shortened commit SHA selects the folder with that exact label"; line 37: no short-SHA index) and by no DNS for the bare preview host (line 47). The doc-conformant router tests are in `scripts/cloudfront-router.test.mjs`: exact folders with no pointer read, deny-all `robots.txt` on named release and preview hosts, bare hosts answered 404 with no store read.
- [x] 1.2 **Removed.** `releaseForCommit`, the bare-host 301 and the `current:main` branch (routing doc lines 20, 32, 37, 47). `router.js` maps `<label>.preview.<apex>` and `<label>.release.<apex>` to the label as the folder with zero KVS reads; only the apex and canonical host read `current`.
- [x] 1.3 Run `node --test scripts/cloudfront-router.test.mjs`.

## 2. Release lookup keys

- [x] 2.1 **Removed.** No `release:` keys (routing doc line 37: a short-SHA index "would need collision handling, backfills and a withdrawal process. Exact folder names avoid that dependency").
- [x] 2.2 **Removed.** `scripts/load-release-hosts.mjs` (routing doc line 37).
- [x] 2.3 **Removed.** Its `test:redirects` entry (routing doc line 37).
- [x] 2.4 **Removed.** Its test run (routing doc line 37).

## 3. Deploy

- [x] 3.1 In `scripts/deploy-release-guard.test.mjs` and the `deploy()` helper of `scripts/load-redirects.test.mjs`, set the four `_PREVIEW` names only for preview deploys, so a production deploy that needs or writes a preview resource fails. The guard test expects `fixture-production` for `prod` and `fixture-preview` for previews; the full-deploy harness asserts that no call of a `prod` deploy names `preview`. The `load-release-hosts.mjs` assertions are removed with section 2.
- [x] 3.2 `scripts/upload-release.sh` has no `_PREVIEW` checks and no nested `main` upload. Production uploads to `<release-id>/`, previews to `<label>/` with `--delete`. The key-writer step is removed with section 2.
- [x] 3.3 `scripts/deploy.sh` resolves only the four names of the chosen environment.
- [x] 3.4 Run `node --test scripts/deploy-release-guard.test.mjs scripts/manage-release.test.mjs`.

## 4. Terraform

- [x] 4.1 `main.tf` locals: `release_wildcard_domain`, appended to `certificate_san_names` and through it to `distribution_aliases` and `acm_validation_domains`. No `release_domain` or `release_domains`: Terraform publishes wildcard DNS and aliases only (routing doc line 22).
- [x] 4.2 `aws_route53_record.release_wildcard` (`A` and `AAAA`, `allow_overwrite = false`, alias to `aws_cloudfront_distribution.site`). `release_root` is removed (routing doc line 22). The bare preview's records and alias are removed (routing doc line 47).
- [x] 4.3 `FORMS_ORIGIN_ENVIRONMENT = "production"` on `aws_lambda_function.forms_api_prod` and `"preview"` on `aws_lambda_function.forms_api_preview` (design.md, Decision 4).
- [x] 4.4 Run `terraform -chdir=infrastructure/bootstrap-policeconduct fmt -check` and `terraform -chdir=infrastructure/bootstrap-policeconduct validate`.
- [ ] 4.5 Owner step: the read-only plan from the release checkout, with the git-ignored inputs present (verify.md, "Owner steps"). Pass, for the resources of this change: the plan matches design.md Decision 6. It replaces the two site certificate resources (plus, if shown, the apex and `www` validation records). It adds three DNS records: one ACM validation record (`*.release.<domain>`) and the two `release_wildcard` alias records (`A` and `AAAA`). It removes the bare preview's records. It updates in place the production and preview distributions, both CloudFront functions and both forms API Lambdas.

## 5. Forms API origins

- [x] 5.1 Update `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.test.mjs` first. Set `FORMS_ORIGIN_ENVIRONMENT` per test and restore it after. Pass criteria, each checked for `OPTIONS` and for every route in `WRITE_ROUTES`:
  - `production` allows `https://policeconduct.org`, `https://www.policeconduct.org`, `https://abc1234.release.policeconduct.org`, a 40-character `https://<sha>.release.policeconduct.org` and `https://gfn.release.policeconduct.org`: 204 for `OPTIONS` with `access-control-allow-origin` echoing the origin, and the submit route is reached;
  - `production` refuses every preview origin with 403 `Origin not allowed.` and no `access-control-allow-origin`;
  - `preview` allows `https://pr-42.preview.policeconduct.org` and `https://gfn.preview.policeconduct.org`;
  - `preview` refuses every production and release origin with 403 and no CORS headers;
  - both refuse the bare hosts, two-label hosts, labels with a leading or trailing hyphen, a 64-character label, suffixed look-alikes, `http` origins and every entry of `UNTRUSTED_ORIGINS`;
  - an upper-case origin host (`https://ABC1234.RELEASE.POLICECONDUCT.ORG`) is allowed on `production`;
  - with `FORMS_ORIGIN_ENVIRONMENT` unset, empty, `prod` or `Production`, the handler rejects with `Missing or unknown FORMS_ORIGIN_ENVIRONMENT` for `OPTIONS`, `POST` and an origin-free `GET`;
  - the release-ID test that pairs buckets with origins sets `FORMS_ORIGIN_ENVIRONMENT` to match each bucket and keeps its expected status codes.
- [x] 5.2 Run `npm run test:lambda` and confirm the new tests fail before the change.
- [x] 5.3 In `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs`, replace the `pr-<N>` preview pattern with the production and preview host rules over one folder label, the label the router accepts (routing doc line 20), and make `isAllowedOrigin` read `FORMS_ORIGIN_ENVIRONMENT` on each call (design.md, Decision 4). Keep the `https`-only rule and the anchored patterns.
- [x] 5.4 Run `npm run test:lambda`. Pass: every test passes with none skipped, and the c8 report shows every new line of `isAllowedOrigin` covered.
- [x] 5.5 Update `infrastructure/bootstrap-policeconduct/lambdas/forms-api/EGM.md` ("Allowed origins").
- [x] 5.6 In `infrastructure/bootstrap-policeconduct/scripts/deploy-forms-api.sh`, add `origin:FORMS_ORIGIN_ENVIRONMENT` to the `--query` of the validation loop, require `production` for `$PROD_FN` and `preview` for `$PREVIEW_FN`, and stop with `FORMS_ORIGIN_ENVIRONMENT differs for <fn>; apply bootstrap Terraform before deploying code` before any `publish-version`. `scripts/deploy-forms-api.test.mjs` covers the variable missing or wrong on either function. Update `infrastructure/bootstrap-policeconduct/scripts/EGM.md`. Pass: `npm run test:infra` passes with none skipped.

## 6. Analytics and Sentry on release hosts

- [x] 6.1 Write `scripts/release-host.test.mjs` first and add it to `test:client`. Pass: `true` for `abc1234.release.policeconduct.org`, `ABC1234.RELEASE.POLICECONDUCT.ORG`, a 40-character label and `gfn.release.policeconduct.org`; `false` for `policeconduct.org`, `www.policeconduct.org`, `release.policeconduct.org`, `a.b.release.policeconduct.org`, `-abc.release.policeconduct.org`, `pr-42.preview.policeconduct.org`, `localhost`, `abc1234.release.policeconduct.org.evil.example` and the empty string.
- [x] 6.2 Add `src/lib/client/release-host.js` with `isReleaseHost(hostname)`: one folder label followed by `.release.policeconduct.org`, after lower-casing.
- [x] 6.3 In `sentry.client.config.ts`, when `isReleaseHost(window.location.hostname)` is true, skip `Sentry.init`, the replay loader and `window.__IPC_SENTRY_FEEDBACK__`. Every other host keeps today's code path.
- [x] 6.4 In `tests/e2e/analytics.spec.mjs`, add `https://abc1234.release.policeconduct.org` to the "does not collect or load Google" origin loop and forward the release host to the dev server.
- [x] 6.5 Move host forwarding into `tests/e2e/helpers/forward-host.mjs` (`forwardHost(page, baseURL, origin)`) and use it in both specs. In `tests/e2e/forms-submit.spec.mjs`, add "feedback › release host has no Sentry" and "feedback › www keeps Sentry".
- [x] 6.6 Run `npm run test:client` and the two e2e specs. Pass: all tests pass with none skipped.
- [x] 6.7 Update `src/lib/client/EGM.md` and `src/layouts/EGM.md`.

## 7. Documentation

- [x] 7.1 `infrastructure/bootstrap-policeconduct/functions/EGM.md`: exact-folder routing for preview and release hosts with zero KVS reads, `current` for production only, bare `preview.` and `release.` answered 404. The `release:` key contract, the bare-host 301 and "Withdrawing a release host" are removed (routing doc line 37; line 41: "This design adds no per-release withdrawal control").
- [x] 7.2 `scripts/EGM.md`: a production deploy resolves and writes only production resources. `load-release-hosts.mjs` is removed with section 2.
- [x] 7.3 `infrastructure/bootstrap-policeconduct/EGM.md`: release wildcard SAN, alias and DNS records, and `FORMS_ORIGIN_ENVIRONMENT` on both forms API Lambdas.
- [x] 7.4 `README.md` deploy section: release and preview hosts by exact folder, no DNS for the bare hosts, production deploys write only production resources, the forms origins, and no analytics or Sentry on release hosts.
- [x] 7.5 Align `openspec/changes/atomic-sha-deploys/` and `openspec/changes/publish-release-news/` with the routing doc: neither describes the `current:main` mirror, `release:` keys or a bare-host redirect as current or planned behavior, and `npx openspec validate --all --strict` passes.

## 8. Validation

- [x] 8.1 Run `npm run scan:personal-data` and the full `npm run validate` on the final head; resolve every error and warning.

## 9. Rollout (owner, from the release checkout after merge)

The routing doc's step 5 (lines 51-57) is the cutover. verify.md, "Owner steps", lists the commands in order.

- [x] 9.1 **Removed.** No `release:` keys to backfill (routing doc line 37).
- [ ] 9.2 Owner step: stage the cutover and apply Terraform (routing doc lines 52-55).
- [ ] 9.3 Owner step: live checks (routing doc line 55): apex, `www`, `gfn.preview.policeconduct.org`, DNS absence for the bare preview and release names, a migrated redirect and override, valid and missing release labels; the forms `OPTIONS` checks in design.md, Migration Plan; no Google tag and no Sentry request on the release host of a release built after merge.
- [x] 9.4 **Removed.** `current:main` stays while rollback remains an option (routing doc line 57).
- [x] 9.5 **Removed.** The mirror copies stay while rollback remains an option and are retired by the routing doc's retirement step (line 57).
- [ ] 9.6 Owner step: record the cutover evidence in `verify.md`.
