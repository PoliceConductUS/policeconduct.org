> **Host-routing authority.** [Deployment folder routing](../../../docs/deployment-folder-routing.md) (the routing doc) governs hostname-to-folder mapping, preview layout, cleanup and the cutover. This plan follows it. Production alone uses `current`. Preview and release hosts use exact folders.

# Release Hosts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve each production release folder at `<folder>.release.policeconduct.org`, publish no DNS for the bare `preview.` and `release.` names, keep production deploys to production resources, let release hosts submit forms to the production forms API, keep preview origins on the preview forms API only, and turn off analytics and Sentry on release hosts.

**Architecture:** The shared CloudFront router maps `<folder>.preview.<apex>` and `<folder>.release.<apex>` to the exact folder with zero KVS reads; only production reads `current`. Terraform adds the release wildcard to the production certificate, aliases and DNS, removes the bare preview's records and alias, and gives each forms API Lambda a `FORMS_ORIGIN_ENVIRONMENT`. The forms API picks its allowed origins from that setting. `sentry.client.config.ts` skips Sentry on release hosts.

**Tech Stack:** CloudFront Functions (`cloudfront-js-2.0`) with KeyValueStore, Node `node:test`, Playwright, Bash, Terraform.

**Spec:** `openspec/changes/release-hosts/specs/deploy-hosting/spec.md`, with `design.md` (Decisions 1–6) in the same folder. Read both, and the routing doc.

**Task map:** tasks.md 1→Task 1, 2→removed, 3→Task 2, 4→Task 3, 5→Task 4, 6→Task 5, 7→the doc steps in Tasks 1-5 and Task 6, 8→Task 7, 9→Task 8.

## Global Constraints

- Release ID pattern: `^[0-9a-f]{40}$`. The release ID is the full commit; a rebuild of the same commit goes to the same folder.
- Folder label: 1 to 63 lowercase letters, digits and internal hyphens, `[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?`. The router lowercases the `Host` header. The forms API and `isReleaseHost` use the same label rule.
- `router.js` is a Terraform template: no `${...}` except `${domain_name}` and `${canonical_host}`.
- Only the apex and `www` may be crawled.
- No inline secrets, no absolute home paths, no new dependencies. Conventional Commits. After each commit run `git town sync` from the task branch folder.
- No terraform apply, AWS write or deploy from the task branch. The owner runs the cutover from the release checkout.

## Review Focus

- A forms API with a missing or misspelled `FORMS_ORIGIN_ENVIRONMENT` must allow no origin, not fall back to either set → Task 4 test "a missing or unknown FORMS_ORIGIN_ENVIRONMENT fails every request".
- A release or preview origin pattern must not be satisfiable by a suffix or a second label (`abc1234.release.policeconduct.org.evil.example`, `a.b.release.policeconduct.org`) → Task 4 refused-origin tests.
- A production deploy must not need or touch a preview resource → Task 2 fixtures.

---

### Task 1: Router exact folders (done: 213f399, b857104)

The router tests in `scripts/cloudfront-router.test.mjs` cover exact folder selection with absent or stale pointer keys, the deny-all `robots.txt` on named release and preview hosts, and bare hosts answered 404 with no store read. `functions/EGM.md` describes the routing.

- [x] **Step 1:** Run `node --test scripts/cloudfront-router.test.mjs`. Expected: all pass.
- [x] **Step 2:** `functions/EGM.md`: bare `preview.<apex>` and `release.<apex>` answer 404 before any other check.

### Task 2: Production deploys write only production resources

**Files:** `scripts/deploy-release-guard.test.mjs`, `scripts/load-redirects.test.mjs`, `scripts/EGM.md`, `README.md`.

- [x] **Step 1:** In the guard test and in the `deploy()` helper of `load-redirects.test.mjs`, set `RELEASE_DATA_BUCKET_PREVIEW`, `S3_BUCKET_PREVIEW`, `KVS_ARN_PREVIEW` and `CLOUDFRONT_DIST_PREVIEW` only for preview deploys. The guard test expects `s3://fixture-production/<release-id>/build/` for `prod` and `s3://fixture-preview/pr-123/build/` for previews.
- [x] **Step 2:** Run `node --test scripts/deploy-release-guard.test.mjs scripts/load-redirects.test.mjs scripts/manage-release.test.mjs`. Expected: all pass; the existing assertion that no `prod` call names `preview` still holds.
- [x] **Step 3:** `scripts/EGM.md` and `README.md`: a production deploy writes only production resources.

### Task 3: Terraform certificate, aliases and DNS (done: 213f399, b857104; forms env in Task 4)

- [x] **Step 1:** `release_wildcard_domain` in `certificate_san_names`, and through it in `distribution_aliases` and `acm_validation_domains`; `aws_route53_record.release_wildcard` (`A`, `AAAA`); no bare preview record or alias.
- [x] **Step 2:** Run `terraform -chdir=infrastructure/bootstrap-policeconduct fmt -check && terraform -chdir=infrastructure/bootstrap-policeconduct validate`. Expected: no output from `fmt`; `Success! The configuration is valid.`
- [ ] **Step 3 (owner):** Read-only plan from the release checkout; see verify.md, "Owner steps", and design.md Decision 6 for the expected plan.

### Task 4: Forms API origins per environment

**Files:** `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs`, `index.test.mjs`, `EGM.md`; `infrastructure/bootstrap-policeconduct/main.tf`; `infrastructure/bootstrap-policeconduct/scripts/deploy-forms-api.sh`, `scripts/deploy-forms-api.test.mjs`, `infrastructure/bootstrap-policeconduct/scripts/EGM.md`; `infrastructure/bootstrap-policeconduct/EGM.md`.

- [x] **Step 1: Write the failing tests** in `index.test.mjs`: default `FORMS_ORIGIN_ENVIRONMENT = "production"` at the top of the file; a `withOriginEnvironment(value, run)` helper; `ALLOWED` and `REFUSED` origin sets per environment; "an allowed origin still reaches the submit handler in its own environment" (204 `OPTIONS` echoing the origin, 400 `Missing required formName.` on submit); "each forms API refuses every origin outside its own environment" (403 `Origin not allowed.` with no CORS header, `OPTIONS` and `POST` on every `WRITE_ROUTES` path); "a missing or unknown FORMS_ORIGIN_ENVIRONMENT fails every request" (unset, empty, `prod`, `Production`; `OPTIONS`, `POST` and an origin-free `GET` reject). The release-ID test sets the environment per bucket.
- [x] **Step 2:** Run `node --test infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.test.mjs`. Expected: the three new tests fail.
- [x] **Step 3: Implement.** `FOLDER_LABEL`, `RELEASE_ORIGIN_HOST_RE`, `PREVIEW_ORIGIN_HOST_RE`, `ORIGIN_HOST_RULES`, and `originHostRule()`, called first in `isAllowedOrigin`, which throws `Missing or unknown FORMS_ORIGIN_ENVIRONMENT` unless the value is `production` or `preview`.
- [x] **Step 4:** Run `npm run test:lambda`. Expected: all pass, none skipped, every new line covered.
- [x] **Step 5:** `main.tf`: `FORMS_ORIGIN_ENVIRONMENT` on both Lambdas. `deploy-forms-api.sh`: query `origin:FORMS_ORIGIN_ENVIRONMENT` and stop on a mismatch before any `publish-version`; four new cases in `scripts/deploy-forms-api.test.mjs` fail first, then pass.
- [x] **Step 6:** Update the three EGM files.

### Task 5: Analytics and Sentry off on release hosts

**Files:** `src/lib/client/release-host.js`, `scripts/release-host.test.mjs`, `package.json`, `sentry.client.config.ts`, `tests/e2e/helpers/forward-host.mjs`, `tests/e2e/analytics.spec.mjs`, `tests/e2e/forms-submit.spec.mjs`, `src/lib/client/EGM.md`, `src/layouts/EGM.md`.

- [x] **Step 1:** `scripts/release-host.test.mjs` fails first (module not found); add it to `test:client`.
- [x] **Step 2:** `isReleaseHost(hostname)`: one folder label followed by `.release.policeconduct.org`, after lower-casing.
- [x] **Step 3:** e2e: `forwardHost(page, baseURL, origin)` helper; the release origin joins the "does not collect or load Google" loop; "feedback › release host has no Sentry" and "feedback › www keeps Sentry". Run against the old `sentry.client.config.ts`: "release host has no Sentry" fails.
- [x] **Step 4:** `sentry.client.config.ts` skips `Sentry.init`, the replay loader and `window.__IPC_SENTRY_FEEDBACK__` on a release host.
- [x] **Step 5:** Run `npm run test:client` and `node scripts/run-e2e.mjs tests/e2e/forms-submit.spec.mjs tests/e2e/analytics.spec.mjs`. Expected: all pass, none skipped.
- [x] **Step 6:** Update the two EGM files.

### Task 6: Cross-change text

- [x] **Step 1:** `openspec/changes/atomic-sha-deploys/` and `openspec/changes/publish-release-news/`: remove text that describes the `current:main` mirror, `release:` keys or a bare-host redirect as current or planned behavior. Align the `deploy-hosting` overrides requirement in `atomic-sha-deploys` with folder routing, so this change's delta adds requirements only.
- [x] **Step 2:** Run `npx openspec validate --all --strict`. Expected: no warning and no info.

### Task 7: Final validation

- [x] **Step 1:** Run `npm run scan:personal-data`. Expected: exit 0.
- [x] **Step 2:** Run the full `npm run validate` on the final head with the `mise.toml` Node and `npm ci`. Expected: exit 0 with no warnings.
- [x] **Step 3:** Write `openspec/changes/release-hosts/verify.md`; commit and `git town sync`.

### Task 8: Cutover (owner, from the release checkout after merge)

The routing doc's step 5 (lines 51-57). verify.md, "Owner steps", lists the commands in order.
