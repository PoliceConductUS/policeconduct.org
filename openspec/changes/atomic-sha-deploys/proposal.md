> [Deployment folder routing](../../../docs/deployment-folder-routing.md) (the routing doc) defines how a hostname selects a folder. `<folder>` below is the release commit in production and the host label, such as `pr-58`, in preview.

## Why

Builds already land in per-commit folders and go live when a CloudFront KeyValueStore (KVS) pointer moves (see design.md "Deploy model before this change"). The OpenSpec record still describes an older plan (`builds/<id>/` folders, `<id>.builds.<domain>` hosts, one distribution) and does not use the project's terms. Five gaps remain:

- Redeploying a commit against newer data uploads nothing new. The release ID is the bare commit, uploads use `--no-overwrite`, and promotion only checks that the completion marker exists.
- `npm run deploy:delete` can delete a production release folder, but the owner requires release folders to be kept forever (owner decision Q7, `.egm-reviews/owner-decisions-round1.md`).
- The route coverage rule shipped under this change has no home in `shared-redirects`.
- A host's files are spread over `build/` and `override/` folders and store keys, so removing a PR means finding each part.
- Redirects live in the KVS as `r:<release-id>:` keys. One real build has about 25,668 redirects, about 3 MB of keys. The 5 MB store fits one release, but releases are kept forever.

## Terms

- **Preview**: a build of an open PR, served at `pr-<N>.preview.policeconduct.org`. A preview is not a release.
- **Release**: a published build of a commit on `main`. Not every `main` commit is released. A release is a folder in the production site bucket.
- **Promote**: write the production `current` key so `www` and the apex serve a chosen release. Promoting an earlier release is how a release is rolled back. A preview deploy updates `pr-<N>/` in place.
- **Release ID**: the full 40-character commit of any uploaded build (`.release/id`, `RELEASE_ID`). It names the production folder and the private `builds/<commit>/` folder. A preview's release ID does not make it a release.

These terms are the owner's (Terms, `.egm-reviews/owner-decisions-round1.md`). Deploys have no approval gate (same source).

## What Changes

### One folder per PR or release

- From: pages in `<folder>/build/`, pages the daily job publishes in `<folder>/override/` with a KVS marker for each, and redirects in KVS keys.
- To: one folder, `<folder>/`, holds everything the host serves (owner decision, 2026-12-10). The daily job replaces a page in place, and S3 keeps the built page as an earlier version. A redirect is an empty file at its old path. Each request is one S3 read.
- Adding a PR or release only uploads files. Removing one deletes one folder.
- The preview store, the override keys and the redirect keys are removed. The production store holds only `current`.

### Rebuilding a commit replaces its folder

- From: the release ID is the full commit. A second deploy of the same commit against newer data silently keeps the old pages, because uploads use `--no-overwrite`.
- To: the release ID is still the full commit. A rebuild of the same commit replaces `<folder>/` in the site bucket and `builds/<commit>/build/` in the release data bucket, and removes files the new build no longer produces. The deploy then writes the redirects again. Pages the daily job replaced return to the built page until its next run (owner decision, 2026-12-10). A rebuild never writes, deletes or reads `builds/<commit>/data/`. The build does not upload the data it read: no page data, no roster, no aliases. It uploads `builds/<commit>/build/release.json` (`{commit, branch, pr, dataVersion}`) last, as the completion marker. The build records the data version it read: the `version` of the newest row (the chain head) in intake's `public.data_mutation_applied` ledger. Every page carries it in `data-data-version` on `<html>`, next to `data-release-id`, and the local `.release/source.json` records it as `dataVersion` (it is not uploaded; `release.json` is the uploaded record).
- Release folders uploaded before this change have no `builds/<commit>/build/release.json`. They cannot be promoted. Nothing writes a `release.json` for them (owner decision, 2026-11-22).

### Redirect files replace redirect keys

- From: `scripts/generate-redirect-map.mjs` writes `dist/_redirect-map.json`. `scripts/promote.sh` loads it into KVS `r:<folder>:` keys. The router answers 301 from those keys, including `/*` wildcard keys.
- To: each redirect is an empty S3 file at its old path in `<folder>/`, with its target in the `x-amz-meta-redirect-location` header (owner decisions, 2026-11-22 and 2026-12-10).
- A separate command writes them: `npm run redirects:build -- [<commit>]` for a release, `npm run redirects:build:preview -- <label>` for a preview folder such as `pr-58`. It compares the `www` sitemap with the target build and derives the full set each time. It carries forward the exact redirects `www` serves, points them at current pages, and adds one for each page that moved. It skips the paths in `route-absences.json`, pages that aged out, and old video pages. It reports every old path that has no target, with the reason.
- A CloudFront Function turns the file's header into a 301 with the query string kept.
- `npm run deploy -- <environment>` checks the redirect set after the site build, uploads the pages and writes the redirects. A production deploy then promotes.
- Each page names its record in its ld+json, so a later redirect build can find where an old page moved.
- Removed: KVS `r:` keys, wildcard redirects, `scripts/load-redirects.mjs`, `scripts/generate-redirect-map.mjs`, `scripts/workspace-redirects.mjs`. The production KVS keeps `current`.

### Keep every release; remove a preview when its PR closes

- From: `npm run deploy:delete` deletes a production release folder, its release data and its KVS keys.
- To: no command deletes a release folder. Closing a PR deletes exactly its `pr-<N>/` folder.

### Replaced pages stay with their release

- A page the daily job replaces is in the folder of the release `www` served at that time (owner decision Q6). A new release starts with its built pages; promoting an earlier release serves that release's own.

### Route coverage moves to `shared-redirects`

- The shipped rule that every prior URL has a disposition becomes an ADDED requirement on `shared-redirects`, checked against the redirect build's output: every `www` sitemap path is a route in the target, has a redirect file, or has no target with a recorded reason. `route-absences.json` keeps its `{ path, reason }` entries of exact paths and becomes the list of redirect exclusions.

## Non-Goals

- Release-host forms origins, analytics and Sentry, certificate and DNS, and the removal of the bare preview host. `openspec/changes/release-hosts/` covers them. Both changes are in PR #58.
- Incremental rendering. Removed for now.
- Moving builds or deploys into CI. Builds and deploys run locally through `npm run deploy -- <environment>`. The CI publication items stay deferred until a change adds CI publication (see `fix-pr-checks`).
- The intake database handoff. That is intake's work.
- Slug-change redirects. Published slugs never change, so no bulk redirect design is needed.

## Capabilities

### New Capabilities

- `deploy-hosting`: release folders and IDs, promotion, how the router picks a release per host, replaced pages, indexing, and folder lifecycle. It will be the one release capability: task 1.7 removes the separate release-folder rules from `publish-release-news` (owner decision Q13, `.egm-reviews/owner-decisions-round1.md`). Redirect semantics stay in `shared-redirects`.

### Modified Capabilities

- `shared-redirects`: adds the redirect build, the prior-URL coverage requirement checked against its output, and pages naming their record. Redirects are served from redirect files in the folder the host serves, not from KVS keys. The generator-based requirements are removed.
- `historical-case-redirects`: removed with the generator.
- `legacy-static-search-aliases`, `video-watch-pages`: their redirects are carried forward instead of generated.

## Impact

- `src/lib/data-version.js` (new), `src/layouts/SiteLayout.astro`, `scripts/build-release.mjs`, `scripts/validate-schema-contract.mjs` (ledger table in `requiredTables`): read the data version once from the ledger, render it on every page and record it in `.release/source.json` and `.release/build/release.json`.
- `scripts/write-release-news.mjs` (deleted), `scripts/build-release.mjs`, `scripts/release-files.mjs`, `src/lib/data/release-news.ts`, `src/lib/data/coverage.ts`: the build stops writing page data, the roster and aliases.
- `scripts/upload-release.sh`: upload to `<folder>/`, replace it on a rebuild, write the redirects, and upload `release.json` last.
- `scripts/cleanup-preview.mjs`, `.github/workflows/cleanup-preview.yml`: delete the folder only.
- `infrastructure/bootstrap-policeconduct/lambdas/release-api/`, `release.tf`: no store writes; the daily job's role may read and replace page files.
- `infrastructure/bootstrap-policeconduct/lambdas/forms-api/`: answer 404 for a path the API does not serve.
- `scripts/promote.sh`: check `builds/<id>/build/release.json` instead of `builds/<id>/data/dynamic.json`; stop loading redirects.
- `scripts/build-redirects.mjs` (new, `npm run redirects:build` and `npm run redirects:build:preview`), `scripts/redirect-object-key.mjs` (new), `@aws-sdk/client-s3` (new development dependency), `scripts/page-records.mjs` (new), `scripts/verify-redirect-coverage.mjs`, `scripts/deploy.sh` (the redirect build, with the coverage check in it, replaces the check before the upload), `scripts/promote.sh`, `scripts/load-redirects.mjs`, `scripts/generate-redirect-map.mjs`, `scripts/workspace-redirects.mjs` (deleted, with their tests), `route-absences.json` (kept, now the redirect exclusions), `docs/route-coverage.md`, `package.json` (`build:site`, `redirects:build`, `redirects:build:preview`, `validate:redirects`, `test:redirects`): the redirect build.
- `src/lib/page-identity.js` (new), `src/layouts/SiteLayout.astro`, `src/lib/structured-data.js` and the numbered list pages: each page names its record, and each numbered list names its pages, in ld+json.
- `infrastructure/bootstrap-policeconduct/functions/router.js`, `functions/viewer-response.js` (new), `functions/noindex.js` (deleted), `main.tf`: the router reads only `current`; a preview response headers policy with `noindex`; the viewer-response function on both distributions; no preview store; both site bucket policies grant CloudFront the whole bucket.
- `scripts/manage-release.mjs`, `package.json` (`deploy:delete`): the delete operation is removed.
- `README.md` deploy sections, `infrastructure/bootstrap-policeconduct/README.md`, `scripts/EGM.md`, `src/layouts/EGM.md`, `src/lib/EGM.md`, `infrastructure/bootstrap-policeconduct/functions/EGM.md`: documentation.
- `openspec/changes/publish-release-news/` and `openspec/changes/fix-pr-checks/`: coordinated edits (task 1.7).
- Tests: `src/lib/data-version.test.mjs` (new), `tests/e2e/content-pages-smoke.spec.ts`, `scripts/deploy-release-guard.test.mjs`, `scripts/release-news.test.mjs`, `scripts/cloudfront-router.test.mjs`, `scripts/manage-release.test.mjs`, `scripts/verify-redirect-coverage.test.mjs`, plus new tests for `scripts/redirect-object-key.mjs`, `scripts/page-records.mjs`, `scripts/build-redirects.mjs` and `functions/viewer-response.js` (`scripts/cloudfront-response.test.mjs`). `scripts/load-redirects.test.mjs` is updated by task 2.4 (its `--no-overwrite` assertion) and deleted by task 7.8.
- Operations: after merge, copy the live release to the new layout, apply Terraform, then run `npm run deploy -- prod`. The `r:` keys and the live release's `build/` folder are deleted after the owner closes the rollback window.
