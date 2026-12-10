> [Deployment folder routing](../../../docs/deployment-folder-routing.md) (the routing doc) defines how a hostname selects a folder. This design follows it.

# Design

## Terms

- **Preview**: a build of an open PR, served at `pr-<N>.preview.<domain>` from the folder `pr-<N>/` in the preview site bucket. Not a release.
- **Release**: a published build of a commit on `main`, stored as a folder in the production site bucket. Not every `main` commit is released.
- **Promote**: write the production `current` key so `www` and the apex serve a chosen release. A preview deploy updates `pr-<N>/build/` in place and writes no selection key.
- **Release ID**: the full 40-character commit of any build (`.release/id`, `RELEASE_ID`). It names the production folder and the private `builds/<release-id>/` folder of every build.
- **Folder** (`<folder>`): the top-level folder a host serves. It is the release ID in the production site bucket and the host label, such as `pr-58`, in the preview site bucket.
- **Release data bucket**: the private bucket that holds `builds/<release-id>/build/` (build-owned: the completion marker `release.json` and any build artifacts for the daily job) and `builds/<release-id>/data/` (daily job only). There is one per distribution; the preview one holds only preview builds' files.
- **Override**: a page the release API publishes into `<release-id>/override/` after the release is promoted.
- **Page in the target**: a path whose HTML file is in the target build's `dist/`.
- **Aged out** (`aged_out`): the status of a `page_path` row for a page intake no longer publishes, for example because its agency is no longer selected. The site does not build the page.
- **Redirect file**: an empty S3 object in `<folder>/redirect/` that holds the new path of an old URL in its metadata.
- **Release API**: the `release_api` Lambda (`infrastructure/bootstrap-policeconduct/lambdas/release-api/`, defined in `release.tf`), with operations `release-snapshot` and `publish-page`. The daily job calls it.
- **Intake**: the separate data-import application that loads the site's database. The **daily job** is intake's daily news job (`.github/workflows/discover-news.yml` in the intake repository). It writes `builds/<release-id>/data/` and publishes overrides through the release API.

These terms are the owner's (Terms, `.egm-reviews/owner-decisions-round1.md`).

## Current deploy model (baseline, shipped)

This change starts from the deploy model already in the repository:

- `npm run deploy -- <environment> [--skip-build] [--dry-run]` (`scripts/deploy.sh`) builds the current commit, runs `npm run validate:redirects`, and calls `scripts/upload-release.sh`.
- The release ID is the full current commit of a clean working tree (`scripts/build-release.mjs`). Site files go to `<folder>/build/`. A production upload uses `--no-overwrite`; a preview upload uses `--delete`. Today the build also uploads its page data, roster and aliases to `<release data bucket>/builds/<release-id>/data/`, with `dynamic.json` uploaded last as the completion marker. This change replaces that (see "Build and daily storage").
- `scripts/promote.sh <release-id> [namespace]` checks the completion marker (today `builds/<release-id>/data/dynamic.json`; `builds/<release-id>/build/release.json` after task 2.7) and `<folder>/build/index.html`, loads `<folder>/build/_redirect-map.json` into the `r:<folder>:` keys (`scripts/load-redirects.mjs`) and copies it to `<folder>/redirect/`. For `prod` only, it copies the release's `404.html` to the bucket root and writes `current` with the KVS ETag guard. It invalidates `/*`.
- The router reads `current` for the apex and canonical host only. `<label>.preview.<domain>` and `<label>.release.<domain>` serve the folder with that exact label and read no selection key. A production deploy writes only production resources.
- Two CloudFront distributions (`site`, `preview`), each with its own site bucket, release data bucket and KVS (`site_redirects`, `preview_redirects`). Both run the same router source (`infrastructure/bootstrap-policeconduct/functions/router.js`, rendered by `local.shared_router_code` in `infrastructure/bootstrap-policeconduct/main.tf`). The preview distribution also runs `functions/noindex.js` on viewer-response.
- The release API writes `<release-id>/override/*` objects and `o:<release-id>:<path>` keys; the router serves the override when its key exists for the promoted release.
- `npm run deploy -- prod` promotes the release it uploads. There is no approval gate (owner Terms, `.egm-reviews/owner-decisions-round1.md`) and no separate promote step. Production deploys run from `main` after the PR merges. Promoting an earlier release uses `npm run deploy:promote -- <release-id>`.

Router behavior is tested in `scripts/cloudfront-router.test.mjs`; deploy ordering in `scripts/deploy-release-guard.test.mjs`.

A build folder `<release-id>/build/` changes only when the same commit is rebuilt and uploaded again (see Rebuilding a commit). After promotion, two things change a release outside a deploy: the release API writes `<release-id>/override/` objects and `o:<release-id>:` keys (a per-release overlay), and the daily job writes `builds/<release-id>/data/` in the production release data bucket (through the `intake_news` role in `infrastructure/bootstrap-policeconduct/release.tf`). Promotion invalidates `/*` because the error page and overrides change outside the cache key. Each bucket has one root `404.html`. Production promotion writes the production one; Terraform writes the preview one (`infrastructure/bootstrap-policeconduct/preview-entrypoints.tf`).

`openspec/changes/release-hosts/` is in the same PR (#58). Its preview router is already live (the Terraform plan of 2026-12-10 shows no change to it). It adds release-host requirements (exact folder, forms origins, analytics and Sentry off, certificate and DNS) to `deploy-hosting`. Its router and Terraform code is already in this branch. The Terraform applies after merge publish both changes, and this change archives first.

## Goals

- Record the shipped deploy model as the baseline, in the project's terms.
- Let a commit be redeployed against newer data into its same release folder, and record the data version the build read.
- Keep every release folder. Closing a PR removes exactly its `pr-<N>/` folder and override keys.
- Document that overrides stay with their release.
- Move the route coverage rule into `shared-redirects`, checked against the redirect build's output.
- Serve redirects from redirect files in `<folder>/redirect/` instead of KVS `r:` keys, derived each time by a separate redirect build that compares the `www` sitemap with a target release or open-PR preview.

## Non-Goals

- One distribution or `<id>.builds.<domain>` hosts.
- Release-host forms origins, analytics, certificate and DNS (`release-hosts`).
- Incremental rendering (removed for now).
- Moving builds or deploys into CI. The CI items stay deferred until a change adds CI publication (`fix-pr-checks`).
- The intake database handoff (intake's work).
- Redirects for changed slugs. Published slugs never change.

## Rebuilding a commit against newer data

The release ID stays the full 40-character commit. A rebuild of the same commit against newer data goes to the same folder.

- The build records the data version it read (see "Data version" below). Every page carries it, and `.release/source.json` records it as `dataVersion`, beside `commit`, `branch` and `pr`. `scripts/build-release.mjs` writes the same four values to `.release/build/release.json`, which is uploaded last as the completion marker (see "Build and daily storage").
- `scripts/upload-release.sh` replaces the build-owned files instead of skipping existing ones. It syncs `dist/` to `<folder>/build/` and `.release/build/` to `builds/<commit>/build/` without `--no-overwrite` and with `--delete`, so changed files are replaced and files the new build no longer produces are removed. Those two prefixes then equal the latest build.
- `--delete` applies only to those two build-owned prefixes. No upload names `<folder>/override/`, `<folder>/redirect/` or `builds/<commit>/data/`.
- `release.json` is uploaded last. The `.release/build/` sync excludes it, so `--delete` does not remove it; the last step replaces it.
- A rerun with `--skip-build` resumes an interrupted upload: sync uploads only files that differ.
- A `prod` deploy writes only the production buckets, and a preview deploy only the preview buckets.
- `scripts/release-files.mjs --verify` keeps its check that the release ID and `.release/source.json` `commit` equal the current commit. Its completion inventory covers `dist/` and `.release/build/`.
- `promote.sh` checks `builds/<id>/build/release.json` (task 2.7). The release API routing needs no change. Redirects move to their own folder (see "Redirect build").
- Existing release folders are already named by the bare commit. Nothing is migrated.

## Build and daily storage

Owner decision, 2026-11-22: a rebuild of a commit cannot and will not overwrite anything the daily job generated. The build does not upload the data it used; the daily job has no access to it and rebuilds pages from the original page.

| Bucket       | Prefix                   | Owner          | Rebuild                        |
| ------------ | ------------------------ | -------------- | ------------------------------ |
| site         | `<folder>/build/`        | build          | replaced, `--delete`           |
| site         | `<folder>/override/`     | daily job      | never written, deleted or read |
| site         | `<folder>/redirect/`     | redirect build | never written, deleted or read |
| release data | `builds/<commit>/build/` | build          | replaced, `--delete`           |
| release data | `builds/<commit>/data/`  | daily job      | never written, deleted or read |

- `builds/<commit>/build/` holds only build-specific artifacts meant for the daily job, plus `release.json`. Today `release.json` is the only file. A later change may add artifacts such as templates there.
- `release.json` is `{commit, branch, pr, dataVersion}`. It is uploaded last. Its presence marks a complete release for `promote.sh`, the Forms API release check (`publish-release-news` task 7.11).
- The build writes no page data, roster or aliases anywhere. `scripts/write-release-news.mjs` is deleted (task 2.6). If the daily job needs a roster or page list, it derives it from the original pages (`publish-release-news` task 7.13). The site adds no substitute.
- Release folders uploaded before this change have `builds/<commit>/data/dynamic.json` and no `release.json`. They cannot be promoted (owner decision, 2026-11-22). Nothing deletes or rewrites their files, and nothing writes a `release.json` for them. A release host serves whatever folder its label names, so it also serves these (see "Open questions").

## Data version

Owner decision, 2026-11-20 to 2026-11-22 ("Later decisions", `.egm-reviews/owner-decisions-round1.md`): the data version of a build is the `version` of the newest row in intake's data-mutation ledger, `public.data_mutation_applied`. Values look like `000015`. Intake does not change; the build reads what is already there.

- The newest row is the chain head. Intake's ledger (`supabase/migrations/20260905000000_data_mutation_ledger.sql` in the intake repository, ADR 0033) gives each row a `previous_version` that references its parent's `version`, with `unique (previous_version)`, and applies an entry only after its parent is in the ledger. So the one row whose `version` no row names as `previous_version` is the newest row applied.
- `src/lib/data-version.js` exports two functions. `headVersion(rows)` is pure: it returns the `version` of the one row that no row names as `previous_version`, and throws on zero or more than one. `readDataVersion()` is async: it imports `./db.js` dynamically, runs `SELECT version, previous_version FROM public.data_mutation_applied`, and returns `headVersion(rows)`. Importing the module opens no connection (`src/lib/db.js` builds its pool at import and loads `.env`).
- Exactly one head is expected. Zero rows (including an empty ledger) or more than one head stops the build with an error. A missing table stops the build through the query error. There is no fallback value. `scripts/validate-schema-contract.mjs` lists the table in `requiredTables`.
- The build reads the data version once. `scripts/build-release.mjs` always calls `readDataVersion()` before `npm run build:site` and ignores any inherited `DATA_VERSION` (for example from `.env`). It writes the value to `.release/source.json` and `.release/build/release.json` as `dataVersion`, and passes it to the site build as `DATA_VERSION`, the same way it passes `RELEASE_ID`.
- `src/layouts/SiteLayout.astro` uses `process.env.DATA_VERSION` when set, and otherwise awaits `readDataVersion()` once per build process (memoized at module level). That covers `npm run build:site`, `npm run dev` and the e2e dev server. `npm run dev` and `npm run test:e2e` therefore need a local `public.data_mutation_applied` with one chain head; the shared local database loaded by intake has one.
- `SiteLayout.astro` renders `data-data-version="<version>"` on `<html>`, next to `data-release-id`. Every built page carries both.
- The version is read at build time. It is never written into code or config.
- A database reset empties the ledger and replays the same chain (ADR 0033), so the head returns to the same version for the same data. If intake starts a new chain lineage (intake ADR 0034: the chain and the intake cache are one lineage), a version can name different data than before. A data version then identifies data only together with the build time. The owner accepted this for simplicity.

## Previews

The router serves any `<label>.preview.<domain>` from the folder `<label>/` in the preview site bucket, as the routing doc states. A PR preview uses the label `pr-<N>`. Whether `scripts/deploy.sh` keeps accepting `PREVIEW_NAME` for other labels is an open question below.

## Overrides stay with their release

The router looks up `o:<release-id>:<path>` for the promoted release only. A new release starts with no overrides; its build renders the same content from data, and the release API publishes new overrides to it. Promoting an earlier release serves that release's own overrides. Promotion does not copy overrides between releases (owner decision Q6, `.egm-reviews/owner-decisions-round1.md`).

A rebuild of the same commit keeps that release's overrides. Each override keeps the `data-data-version` of the build it was rendered from until the daily job publishes that page again from the rebuilt original (owner, 2026-11-20 to 2026-11-22: override pages keep their release's data version).

## Lifecycle

- Release folders in the production site bucket and their production release data (`builds/<release-id>/build/` and `builds/<release-id>/data/`) are kept forever (owner decision Q7, `.egm-reviews/owner-decisions-round1.md`). `scripts/manage-release.mjs` no longer deletes a production release folder.
- When a PR closes, `scripts/cleanup-preview.mjs` deletes exactly the `pr-<N>/` folder in the preview site bucket, which holds its build, overrides and redirect files, and its `o:pr-<N>:` keys, then invalidates the preview distribution. Other previews and the private `builds/<commit>/` records stay. This is shipped; this change only removes its `r:` key deletion once no `r:` keys are left.
- `npm run deploy:delete` is removed (task 4.2).

## Route coverage

A slug never changes, but the path around it can. For example, `/law-enforcement-agency/federal/ice/` became `/dc/district-of-columbia/washington/ice/`. Those old paths need redirects.

Every `www` sitemap path has one of five outcomes in the target build:

1. It is a page in the target.
2. It has a redirect file that points to a page in the target.
3. It is listed in `route-absences.json`.
4. Its record's page row in `.release/page-path.json` has status `aged_out`.
5. It returns 404, and the redirect build reports one of these reasons:
   - old video page
   - numbered list page with no match: no page in the target lists its first entry
   - old page returns 404 on `www`
   - record not in the target
   - owner answered none

`route-absences.json` keeps its entries `{ "path", "reason" }` of exact paths and becomes the list of redirect exclusions (owner decision, 2026-11-22): old URLs that may return 404. The redirect build creates no redirect for a listed path and carries none forward from it. To retire a redirect, add its old path with a reason in a commit. Retiring is permanent once a release without the redirect is promoted: the old path is then in neither the `www` sitemap nor the list `www` serves. The same holds for a redirect dropped because its target aged out.

## Redirect build

Owner decisions, 2026-11-22 and 2026-12-10 ("Redirect layer" and its correction, `.egm-reviews/owner-decisions-round1.md`):

- A separate redirect build compares the `www` sitemap with a target and derives the full redirect set every time. Nothing is committed.
- It writes only redirect files, to `<folder>/redirect/` in the target's site bucket. `<folder>` is the full commit for a release and `pr-<N>` for a preview.
- `<folder>/build/` (release build), `<folder>/override/` (daily job) and `<folder>/redirect/` (redirect build) are three independent sibling folders. No writer touches another's folder.
- CloudFront checks the redirect folder last, through an origin group, only when the page would be a 404.

### Page identity

Each page names the record it shows, in its ld+json, so a later redirect build can read it from the old page on `www`.

- The identity of a page is its record and its place below that record: `entity_kind` and `entity_id` from the page's `public.page_path` row, plus `subpage`, the part of its path after the record's own page. The record's own page is its row with `page_type` `agency`, `civil_case`, `federal_agency`, `licensing_authority`, `location`, `personnel` or `report`. `subpage` is empty for the record's own page, `counties/` for a state's county list, and `reports/2022/` for a report archive year. This identity is unique for every `page_path` row (checked on 175,310 rows, 2026-12-10). `entity_kind` and `entity_id` alone are not: topic, list and archive pages share their record.
- `pageIdentities(rows)` (`src/lib/page-identity.js`) turns `page_path` rows into identities. The redirect build uses it on `.release/page-path.json`, which `scripts/refresh-build-projections.mjs` already writes with every row. `src/layouts/SiteLayout.astro` uses it on the same file in a release build and on a query in the dev server, where the file does not exist. The layout looks up the page's own canonical path and renders one ld+json entry with the canonical `url` and `"identifier": { "@type": "PropertyValue", "propertyID": "policeconduct.org/<entity_kind>/<subpage>", "value": "<entity_id>" }`.
- A page with no `page_path` row (the home page, the FAQ, `/page/<n>/` and `/watch/<id>/` pages) carries no identifier.
- For the numbered-list rule below (owner decision, 2026-11-22), every numbered list page except the data-annotation lists, whose entries have no page, names its listed pages in its existing ld+json `ItemList`, in page order. `civil-cases/page/`, `counties/page/`, `places/page/` and the agency `agencies/`, `civil-cases/` and `reports/` pages gain the list where they lack it.

### `npm run redirects:build` and `npm run redirects:build:preview`

One script, `scripts/build-redirects.mjs`, exposed as two npm scripts. With `--derive` it stops after step 5; with `--write` it runs only step 6.

- `npm run redirects:build -- [<commit>]` targets a release. The default is the tip of `origin/main`. It writes `<commit>/redirect/` in the production site bucket.
- `npm run redirects:build:preview -- <pr-number>` targets an open PR's preview. It writes `pr-<N>/redirect/` in the preview site bucket and never touches the production bucket.

The target must be the local build: `dist/` and `.release/page-path.json`, with `.release/source.json` naming the target commit. For a preview, the target commit is the checkout's `HEAD`, and `https://pr-<N>.preview.policeconduct.org/` must serve that commit in `data-release-id`. Anything else stops the command before it writes. Reading a target from its release host (owner decision, 2026-11-22) is task 7.14, after release hosts are live.

It reads from `www`:

- the sitemap;
- `/_redirect-map.json`, the redirects `www` serves now. The current production build publishes this file from its `build/` folder. Every later release publishes it from its `redirect/` folder, at the same URL. So the first run and every later run read the same thing the same way;
- each old page it must resolve.

Steps:

1. Read the sitemap and the redirect list. Old pages are read in step 3, at most 8 requests per second, because the site firewall blocks an address after 3,000 requests in 5 minutes. Try each request up to 3 times; after a 429, wait for its `Retry-After`, which does not count as a try. Status 200 is success; for an old page, 404 is also a valid answer. Anything else stops the command, and nothing is written.
2. Carry forward. Take the exact entries of `/_redirect-map.json`; drop entries that end in `*` (owner decision, 2026-11-22: no wildcards). Add a trailing slash to an old path whose last segment has no `.`, and merge entries that then agree. Two different targets for one old path stop the command. Drop an entry whose old path is excluded or is a page in the target.
3. List the missing paths: `www` sitemap paths that are not pages in the target. Give each one the first outcome that applies:
   - **Excluded**: listed in `route-absences.json`. No target; the reason is the entry's.
   - **Aged out**: its page row, or the row of the page above its `page/<n>/` or `watch/<id>/` suffix, is `aged_out`. No target.
   - **Old video page**: starts with `/videos/` or `/video/`, or ends in `/watch/<id>/`. No target (owner decision, 2026-11-22).
   - **Numbered list page** `<list>page/<n>/`, where `<list>` is a path such as `/civil-cases/`: take the first entry the old page lists. Resolve `<list>` and that entry to their paths in the target by the rules in this step, because either may have moved. The target is the page among `<list>` and its numbered pages whose `ItemList` names the entry. If no page lists it, or the old page has no `ItemList`, there is no target. This is the only rule that reads target HTML.
   - **Other page with an identifier**: the target is the path in `.release/page-path.json` with the old page's identity. When that row is `aged_out`, the page aged out and has no target. An old page that returns 404 on `www`, or whose identity is not in the target, has no target.
   - **Other page without an identifier**: a page built before this change, or a later page with no `page_path` row.
     - The target is the one published row with the same last path segment and a fitting `page_type`: `personnel` or `civil_case` when the first segment is `personnel` or `civil-cases`, `location` when the path has at most 3 segments, and `agency` or `federal_agency` otherwise. Slugs never change, so one exact match is the same record. The command prints each match made this way.
     - With zero or several matches, the command waits until every other path is resolved, the targets of step 4 included. It then opens the old page in the owner's default browser and asks for the current path, or Enter for none (owner decision, 2026-11-22). The answer also settles the numbered list pages and carried redirects that depend on that page.
     - Task 7.13 deletes the match and the question after a release with identifiers is on `www`. From then on, a missing page without an identifier stops the command unless it is in `route-absences.json`.
4. Re-point. If the target of a carried redirect is not a page in the target, resolve it by the rules in step 3, also when the `www` sitemap does not list it. If it has no target, drop the redirect and report it. If it stays unresolved because the question was not answered, the check fails and names it.
5. Check the set (see "Coverage check"). A failure stops the command before it writes. Save the checked set in `.release/redirect-build/<folder>.json` (git-ignored).
6. Write the saved set, without reading `www` again. Before steps 1 and 6 the command runs `scripts/release-files.mjs --verify`, so only an unchanged build of the current clean commit, from `main` for production, is used. After writing (see "Redirect files"), invalidate `/*` on the target's distribution.

A comparison on 2026-12-10 of `www`'s list and sitemap with this branch's last build gave 25,647 redirects, all carried, and 179 missing paths: 160 exclusions and 19 aged-out pages. With that data no old page is read and nothing is asked.

The command prints the number of redirects carried, added, re-pointed and dropped, the paths with no target by reason, and, after writing, the files written and deleted. The saved file holds the set, the paths with no target, and the redirects re-pointed and dropped. It never reads or writes the database or the intake workspace, and never names `<folder>/build/` or `<folder>/override/` in a bucket call.

### Redirect files

A redirect file is an empty S3 object whose user metadata `redirect-location` holds the target path. Its key is `<folder>/redirect/` plus the file name the router asks for: `/a/b/` and `/a/b` become `a/b/index.html`, and `/a/b.xml` stays `a/b.xml` (`scripts/redirect-object-key.mjs`).

Paths start with one `/`, end in `/` unless the last segment holds a `.`, and hold only printable ASCII without whitespace, `%`, `?`, `#` or `\`, because S3 metadata cannot carry other characters. A path that breaks a rule stops the command before it writes.

`<folder>/redirect/_redirect-map.json` lists the full set, in the format the site already publishes: `{ "generatedAt", "redirects": [{ "from", "to", "status": 301 }] }`.

The command writes in this order and stops when a call still fails after the SDK's retries:

1. Put every redirect file, with `Content-Type: text/html; charset=utf-8` and `Cache-Control: no-cache`.
2. List the folder and delete each key the set does not hold, except `_redirect-map.json`.
3. Put `_redirect-map.json` last. On the first run for a folder, the list exists only if every redirect file was written.

A rerun writes every file again. If a rerun stops early, the folder holds a mix of old and new files and still has the earlier list. Run the command again to repair it. Objects are written through `@aws-sdk/client-s3`, which the Lambdas in this repository already use, because `aws s3 sync` cannot set a different target on each file.

### Serving

Each distribution gets a second S3 origin and an origin group:

- The primary origin is the site bucket, as today.
- The redirect origin is the same bucket with the same origin access control and one custom header, `x-site-origin: redirect`.
- The origin group fails over from the first to the second on 403 and 404. The default cache behavior targets the group. `/api/*` does not change.

CloudFront sends the failover request with the same path as the first one, and an origin's `origin_path` only adds fixed text in front of it. Neither can turn `pr-58/build/a/index.html` into `pr-58/redirect/a/index.html`. A Lambda@Edge origin-request function does that (`infrastructure/bootstrap-policeconduct/lambdas/redirect-origin/index.mjs`):

- If the request's origin carries `x-site-origin: redirect`, replace `/<folder>/build/` or `/<folder>/override/` at the start of the URI with `/<folder>/redirect/`.
- Otherwise return the request unchanged.

The function runs each time CloudFront asks S3 for a file. Files are sent with `no-cache`, so it runs on most requests. It runs twice when the file is missing. It holds no state and calls nothing.

AWS documents that the function runs again for the failover request, that it can read the origin's custom headers and that it can change the URI. AWS does not document whether the S3 signature covers the changed URI. Task 7.1 tests this on the preview distribution with one redirect file. No later task starts until it passes. If it fails, stop and report to the owner.

A viewer-response CloudFront Function (`functions/viewer-response.js`), one resource on both distributions, turns a response that has `x-amz-meta-redirect-location` into a 301. `location` is the header value plus the request's query string, with repeated values kept. It deletes the metadata header. It also deletes `etag` and `last-modified`: every redirect file is empty and so has the same ETag, and a browser that revalidates with it would keep an old target. CloudFront does not run the function when the origin answers 400 or above.

A cache behavior allows one function per event, so `functions/viewer-response.js` replaces `functions/noindex.js`, which is deleted. The preview distribution gets its own response headers policy: the security headers both distributions send today plus `X-Robots-Tag: noindex, nofollow`. It covers every response except `/api/*`, including 404 pages and redirects.

When the redirect file is missing too, the existing `custom_error_response` entries return `/404.html` with status 404, as today.

S3 answers 403, not 404, for a missing file, because the bucket policies grant CloudFront `s3:GetObject` and no `s3:ListBucket`. Both policies add `<bucket>/*/redirect/*` to their allowed resources.

A viewer cannot read a redirect file by its own path: the router answers 404 for `/<x>/redirect/`.

### Router and removed code

- The router drops `mappedTarget`, its `r:` lookup. It still reads `current` (production) and `o:` keys. A page or override always wins over a redirect.
- `scripts/promote.sh` no longer copies `_redirect-map.json` or runs `load-redirects.mjs`. For `prod` it checks that `<commit>/redirect/_redirect-map.json` exists before it writes `current`, as it checks the build's own marker.
- Deleted with their tests: `scripts/load-redirects.mjs`, `scripts/generate-redirect-map.mjs`, `scripts/workspace-redirects.mjs`. The build no longer writes `dist/_redirect-map.json`, so a request for `/_redirect-map.json` falls through to `<folder>/redirect/_redirect-map.json`. Nothing reads the intake workspace `redirects.json`; its entries are already in the list `www` serves.

### Coverage check

`checkRedirects()` (`scripts/verify-redirect-coverage.mjs`) runs inside the redirect build, before it writes. It fails unless:

- every `www` sitemap path has one of the five outcomes in "Route coverage", with one of the listed reasons;
- every redirect points to a page in the target that is not itself an old path;
- no redirect starts at a path in `route-absences.json` or at a page in the target.

A missing path whose page row is `published` fails unless it is in `route-absences.json`: the build lost a page it should have. A missing or malformed input file fails. The check prints every failing path. Paths with the reason "record not in the target" pass, as the owner decided ("no target → 404", 2026-11-22), and the command lists them by name, so a data loss is visible.

### Order

- `npm run deploy -- prod`: build, derive and check the redirect set (`scripts/build-redirects.mjs <commit> --derive`), upload the pages, write the checked set (`--write`), promote. The check needs only the local build and `www`, so a bad set stops the deploy before the 7.6 GB upload. The files are written after the pages they point to. `<commit>` is the one in `.release/id`. Rerun with `--skip-build`. `npm run deploy -- prod --dry-run` stops after the check.
- `npm run deploy -- preview`: build and upload, with no coverage check. Then run `npm run redirects:build:preview -- <N>`, which checks and writes. The folder is stable, so redirects stay in place between pushes; rerun the command after a push that moves or removes pages.
- Closing a PR deletes `pr-<N>/`, which holds its redirects.
- Promoting an earlier release serves the redirects in that release's own folder. A release uploaded before this change has no redirect files, though it may have a `_redirect-map.json` that the earlier `scripts/promote.sh` copied. It also has no `release.json`, so the new `scripts/promote.sh` refuses it (task 2.7).

### Cutover

Before merge, task 7.1 applies only the preview distribution, its bucket policy, the log permission of the new function, and the resources they depend on, with `-target`. The plan also carries two preview changes of `release-hosts`: the bare `preview.<domain>` alias goes away and the preview forms function is updated. No production resource changes. The new function shares the Lambda limit with the production forms function, so the limit is raised before task 7.1.

After merge, follow plan.md, "Redirect cutover". Two applies: first the forms functions and the certificate, which work with the old release; then, after the deploy, everything else.

- **Raise the Lambda limit before any use.** This account allows 10 Lambda executions at a time in each Region, shared with the forms functions in us-east-1 (read 2026-12-10). CloudFront answers an error for a request it cannot run the function for. AWS's usual limit is 1,000.
- **Deploy first, then apply.** `www` serves the old release and its `r:` keys until promotion. Old URLs return 404 from the promotion until the apply finishes, because the old router looks for `r:` keys the new release does not have. Applying first would break old URLs for the whole build and upload.
- **Run no redirect build between the promotion and the end of the apply.** `www` cannot serve `/_redirect-map.json` until the origin group exists.
- **Keep the `r:` keys until the owner closes the rollback window.** The previous router reads them.
- **To roll back**, promote the earlier release with the previous `scripts/promote.sh`, then restore the routers and both distributions with the targeted apply in `openspec/changes/release-hosts/verify.md`, step 12. Both run from a worktree of the commit before the merge. Old URLs return 404 until that apply finishes. The new functions stay in place unused.

## Alternatives considered

- One distribution vs two: two kept. Previews need their own certificate, bucket, KVS and `noindex` header.
- Pointer promotion vs overwriting the bucket root: pointer kept. Rolling back is promoting an earlier release.
- A new folder per rebuild (a version or data version in the release ID) vs the same folder: same folder chosen (owner decision Q4, corrected 2026-11-20, `.egm-reviews/owner-decisions-round1.md`). A folder per rebuild would give an atomic switch and keep the earlier build for rollback. It would change the release-ID contract in `scripts/build-release.mjs`, `scripts/release-files.mjs`, the Forms API release check and `<commit>.release` hosts. The same folder keeps the release ID equal to the commit, and the build records the data version it read.
- Upload to a staging prefix, then switch: not chosen. The switch would need a second pointer per release, or a copy of the whole folder (about 7.6 GB per build), and Q4 keeps one folder per commit.
- Newest row by `applied_at` vs the chain head: chain head chosen. `applied_at` defaults to the transaction start time (`now()`), so entries applied in one transaction share a timestamp. The chain is the order intake enforces.
- Preview cleanup by a sweep of every folder no `current*` key names (owner decision, 2026-11-22) vs the exact `pr-<N>/` folder: exact folder. Preview keys stopped naming folders with the routing doc (2026-12-08), so the sweep would delete every open preview.
- Copying overrides on promotion: not done. Each release renders its own content from data.
- Redirects in the KVS (`r:` keys) vs redirect files: files chosen (owner decision, 2026-11-22). One release's keys fill most of the 5 MB store.
- Astro `redirects` vs redirect files: Astro writes meta-refresh pages with status 200, not 301.
- Expanding `/*` entries from database counts, or a retired prefix list in the router, vs no wildcards: no wildcards. One pattern sends many old URLs to one page, and the check cannot compare old and new URL by URL (owner decision, 2026-11-22, "wildcard patterns go away"). Old video URLs and old page numbers that no sitemap listed return 404.
- A page map (old URL to record) vs reading the record from the old page: the old page. A map is a second copy of each URL's record that can drift from the page (owner decision, 2026-11-22, "no page map").
- A redirect list committed in this repository, or redirect files written into `<folder>/build/` by the release build, vs a separate redirect build with its own sibling folder: the redirect build (owner decision "Redirect layer", 2026-11-22). A rebuild of a commit never touches its redirects, and the release build never depends on `www`.
- Redirect lookup in the router (KVS keys or a HEAD per request) vs an origin group that checks `<folder>/redirect/` only for a missing page: origin group (same decision). A router lookup would add work to every request.
- A top-level `redirect/<folder>/build/` folder reached with `origin_path = "/redirect"` and no edge function vs the sibling `<folder>/redirect/` with a Lambda@Edge rewrite: sibling (owner, 2026-11-22 and 2026-12-10). One folder then holds everything a host serves.
- Setting the folder on each origin from the router (`updateRequestOrigin`, `createRequestOriginGroup`) vs Lambda@Edge: Lambda@Edge. The first changes only the primary origin of a group, and the second accepts no path per origin.
- Failover on 404 only vs 403 and 404: both. S3 answers 403 for a missing file without `s3:ListBucket`.
- Carry-forward by listing the served redirect folder and reading each object vs one published list: the list (owner decision, 2026-11-22, allowed either). `www` already publishes `/_redirect-map.json`, so the first run needs no special case and no run reads the production bucket. Listing needs one request per redirect, about 25,600. The list is written last.
- Redirects on previews: served (owner decision, 2026-11-22). A PR shows the redirects it would get as a release.
- A new committed file of retired URLs vs `route-absences.json`: `route-absences.json` (owner decision, 2026-11-22). It already holds exact paths with reasons for old URLs that may return 404, so it becomes the list of redirect exclusions instead of being deleted.

## Risks and mitigations

- KVS propagation: a pointer change reaches edge locations over time; the `/*` invalidation follows it.
- Partial deploy: a production deploy can stop after the upload but before promotion. Rerunning with `--skip-build` resumes, because sync uploads only files that differ.
- Rewriting a served folder is not atomic: when a commit that `www` serves is rebuilt, the upload rewrites the folder `www` is reading. Visitors can see a mix of old and new files during the upload, and cached pages stay old until the `/*` invalidation after promotion. Mitigation: promotion invalidates `/*` once the upload is complete.
- Daily output on a rebuild: a rebuild never touches `<commit>/override/` or `builds/<commit>/data/`. An override built from the old original stays served for its path until the daily job republishes it from the new original.
- Concurrent deploys: two deploys of the same commit write the same folder, and it can hold a mix of both builds until the last one finishes. Run one deploy of a commit at a time; rerun the deploy to make the folder equal one build. Pointer updates use the KVS ETag; the second writer fails and must rerun.
- Redirect cutover gap: old URLs return 404 between the first promotion and the end of the Terraform apply. Review the Terraform plan before the deploy, so the apply follows at once. The certificate is replaced and validated before the deploy, so the last apply does not wait for it. If the last apply stops partway, fix the cause and rerun it, or roll back.
- Preview redirect build not yet run: a preview serves 404 for old URLs until `npm run redirects:build:preview -- <N>` runs once. A push that moves pages needs another run.
- Exclusion hides a move: a path in `route-absences.json` gets no redirect even when its record has a page in the target. Delete the entry before the next promotion to get one; after it, the old path is no longer in either source.
- Exclusions come from the checkout: the command reads `route-absences.json` from the folder it runs in, not from the target commit. Run release redirect builds from the `main` folder; `npm run deploy -- prod` does.
- A first redirect build that stops before the list is written leaves a folder `scripts/promote.sh` refuses, so `www` always has a list for the next redirect build.
- `www` down: the redirect build writes nothing, and `npm run deploy -- prod` stops before promotion. Rerun when `www` answers.
- Latency: a missing page makes a second S3 request, and the Lambda@Edge function runs on each request CloudFront sends to S3. Error answers stay cached for 60 seconds (`error_caching_min_ttl`). `no-cache` on every file is why most views reach S3; a longer edge lifetime is a separate change.
- Redirect build time: each run puts about 25,600 objects. Task 7.10 records the time.
- Lambda@Edge failure: an error in the function fails every page view that reaches S3, not only redirects. The function has no dependency and no I/O, is tested with both origins, and reaches production only after the preview proof.
- Lambda limit: `www` had at most 1,707 requests in one minute in the week to 2026-12-09, and 4.9 million in 30 days. At about 10 ms each that is under one execution at a time on average, but one page view asks for many files at once and can pass 10. The limit increase comes before task 7.1.
- Redirect rewrite on the commit `www` serves: between writing the redirects and the end of the run, `www` can serve a mix. Rebuilding the live commit already has this property (see "Rewriting a served folder is not atomic").
- Wrong identity on an old page gives a wrong redirect that the coverage check cannot detect, because the target is a real page. The identity comes from `page_path`; fix it in intake, rebuild and rerun.
- Until a release with page identifiers is promoted, unresolved old pages are asked about again on every run. At the end of input the rest stay unresolved and the check fails.
- Lost wildcards: `/videos/*`, `/video/*` and the pagination wildcards are dropped. Old URLs they matched that no sitemap listed return 404 from the first release served with this change.
- Completion marker on a rebuild: `release.json` from the earlier build stays in place until the rebuild's last step. An interrupted rebuild leaves a folder that mixes both builds and still passes the `promote.sh` marker check, so `npm run deploy:promote` would accept it. The marker is not deleted first, because the Forms API release check and `release-hosts` read it while the folder serves. Accepted (the owner accepts breakage that is fixed later). Recovery: rerun `npm run deploy -- <environment> --skip-build` with the same build.
- A rebuild replaces the earlier build of that commit. Nothing keeps the earlier build. If a rebuild of the live commit uses bad data, rollback means promoting an earlier release (older code) or rebuilding the commit again after the data is fixed.
- Data changing during a build: the data version is read once, before `npm run build:site`. If intake applies a data mutation to the shared local database while the build runs, some pages reflect newer data than the recorded version. AGENTS.md "Database Expectations" forbids loading data into a database that has a rebuild in progress. Pause intake for the build.
- Storage: one build is about 7.6 GB of site files (local build, 2026-11-15, 188,094 files in `dist/`). A rebuild re-uploads every file, because a fresh build changes every file's modification time, and that leaves a full set of noncurrent versions in the versioned buckets. In the preview buckets, noncurrent versions expire after 7 days (INS-106; `aws_s3_bucket_lifecycle_configuration.preview` in `main.tf`, and the new rule for the preview release data bucket in task 4.1). The production site and release data buckets have no expiry rule, so each production rebuild adds about 7.6 GB of noncurrent versions that stay billed. This change does not add a production rule.

## Open questions

None of these blocks the redirect work.

- Does `PREVIEW_NAME` stay? The routing doc allows any label. The owner's Terms say a preview is a build of an open PR only. Nothing cleans up a folder such as `gfn/` (task 3.1).
- When does the rollback window close? `r:` keys and old `current:*` keys are deleted then (task 7.12).
- May release hosts serve releases uploaded before this change? The 2026-11-22 decision gave them no release host; the routing doc serves any exact folder.
- How long do the private `builds/<commit>/` records of closed PRs stay?
