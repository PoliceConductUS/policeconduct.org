# Verification

## Route coverage adjustment

Scope: the approved route coverage rule change only. This does not verify the rebuild, preview, or lifecycle work in `tasks.md` sections 2-6.

- Ten executable fixture tests pass, exercising the actual checker with local sitemaps and redirect maps. Before implementation, the accounted intake-gap test failed because the checker rejected the missing profile.
- Covered: exact absence accounting, unaccounted gaps, child/other-path gaps, returning profiles, valid redirects, invalid destinations, redirect chains, invalid entries, missing lists, and malformed JSON.
- Changed JavaScript files pass ESLint; OpenSpec validation passes all seven items; `git diff --check` passes.
- The follow-up fixes all 14 reported ESLint errors: browser globals for mockup scripts, documented CloudFront handler entry points, and unused bindings. The full `npm run lint` command now passes both JavaScript and SQL lint.
- Aggregate validation passes formatting, lint, type checking, shell validation, schema validation (32 tables), OpenSpec checks, and all ten route tests. Browser tests expose existing failures, including hardcoded old profile/report URLs and page assertions. The run was stopped after those failures; full validation is not established.
- `npm run doctor` reports missing Homebrew dependencies and local setup needs.
- The redirect checker now reads the actual generated inventory object (`{ redirects: [...] }`). Tests reproduce the previously ignored redirects using that format and pass after the fix.
- Production sitemaps were captured and compared to current database-backed personnel routes. `route-absences.json` contains 105 currently unmatched profiles; all are unique, published paths absent from the current route set. Ten replacement identities remain unresolved, and 129,924 exact-ID records had changed slugs.
- The full rebuild was stopped pending the slug decision. The resulting partial `dist/` is not release-ready and must not be deployed. Whole-site sitemap coverage and live 404/redirect behavior remain unverified.
- The owner has since decided that published slugs never change (owner decisions, round 1, Q3). The published slugs must be kept; the changed slugs are not to be redirected.
- No deployment or live HTTP verification was performed.

Follow-up identity review removed one profile from the absence list after finding a same-agency profile with a spelling variant of the name. The prior exact-name comparison was incomplete; remaining absences are preliminary unmatched records, not proof that the people are absent under every possible name variant.

## Deployment guard follow-up

Eight isolated executable deployment fixtures failed before the guard was added and pass afterward. They exercised the preview and production deploy paths, with and without `--skip-build`, with failing and passing coverage checks. Those paths are now one command, `npm run deploy -- <environment>`. Failed checks exit before any AWS or redirect-loader call; passing checks follow the build where applicable and precede the upload script. Fixtures use fake npm, AWS, and Node commands and never contact cloud services.

Focused verification passed at the time: all 80 redirect tests (including eight deployment guard fixtures), ESLint for both changed test files, shell syntax validation, OpenSpec validation for this change, formatting, and `git diff --check`. The commit and exit codes of those runs were not recorded.

## Preview build and redirect files, 2026-12-10

Commit `01c44ce5570f7e9c1d7a08b79014b20aabc693f4`, PR 58.

- `npm run validate`: exit 0; 593 unit tests and 285 Playwright tests passed, 0 skipped, no warnings.
- `PR_NUMBER=58 npm run deploy -- preview`: exit 0 in 1 h 44 min. `pr-58.preview.policeconduct.org` serves this commit in `data-release-id`.
- `npm run redirects:build:preview -- 58`: exit 0 in 2 min 33 s. 25,647 redirects, all carried; 0 added, 0 with a new target, 0 dropped, nothing asked. The bucket holds 25,647 empty files and the list in `pr-58/redirect/`. The run printed an AWS SDK warning for each empty file; the script now sends `ContentLength: 0`, which stops it.
- Of the 175,293 paths in the production sitemap, 184 have no page in this build: 160 are in `route-absences.json` and 24 are aged-out personnel pages. An earlier comparison the same day had 19 aged out. The other five belong to the U.S. Marshals Service office in San Antonio, whose last recorded employment ended on 2024-12-03 and passed the two-year Texas filing period.
- These files used the earlier layout (`pr-58/build/` and `pr-58/redirect/`), which the owner replaced the same day with one folder. They were never served as redirects.

## One folder on the preview, 2026-12-10

Commit `bef992f41af7f0b8224834fde52248eea9adad2c`, PR 58.

- `PR_NUMBER=58 npm run deploy -- preview`: exit 0 in 3 h 10 min. 25,647 redirects, all carried; 0 added, 0 dropped.
- Preview-only Terraform apply: 2 added, 4 changed, 1 destroyed (`pr-13/index.html`). No production resource changed.
- 200: `/`, `/about/` and `/tx/`, from this commit. 301: three paths from the redirect list, each with the stored target, both values of a repeated query key and no `x-amz-meta-redirect-location`. After a target change and an invalidation, a request with the earlier validators got a 301 to the new target. A replaced page was served. 404: a path with no file, `/.env`, `/api/.env`, `/api/forms/.env` and `/pr-58/index.html`. The 200, 301 and 404 all carry `X-Robots-Tag: noindex, nofollow`. `/api/forms/submit` answered `OPTIONS` with 204 and `PUT` with 405.
- First run, failed: a redirect requested with `Range: bytes=0-1023` returned 416 in place of the 301. Commit `0426e8a` makes the router remove `Range` for `.html` files. After its apply (1 changed, 0 destroyed), four redirects requested twice each with that header returned the 301 with the stored target and the query string, 8 of 8. A stylesheet requested with `Range: bytes=0-99` returned 206.
- Task 7.11: `npm run redirects:check` against `pr-58.preview.policeconduct.org`: 25,647 checked, 0 failed, in 1 h 31 min. It ran before the `Range` fix was applied.
- `gfn.preview.policeconduct.org`, which Google uses, returns 200 with the same page as before the change. `www` returns 200.
- The `KVS_ARN_PREVIEW` variable is deleted (1 destroyed). Left: the preview store. Terraform ties its deletion to the `A` and `AAAA` records of the bare `preview.<domain>` host, which needs the owner's approval.

## Preview with the rebuilt data, 2026-12-11

Commit `6bcc15cb6a601dca9dfb0f35d9c3026380377d4a`, PR 58. Data version `000016`.

- `npm run validate`: exit 0. Node suites 594 passed, 0 failed, 0 skipped. Playwright 288 passed. Astro checked 377 files with 0 errors, warnings or hints. Schema contract passed for 37 tables. OpenSpec 52 passed.
- Task 2.8: `npm run test:data` exit 0, 46 passed. `npm run test:redirects` exit 0, 139 passed. `node scripts/run-e2e.mjs tests/e2e/content-pages-smoke.spec.ts` exit 0, 5 passed. 0 skipped in each.
- `PR_NUMBER=58 npm run deploy -- preview`: exit 0 in 2 h 14 min. 176,490 pages; 25,647 redirects, all carried, 0 added, 0 dropped; "Wrote 25647 and deleted 0 redirects in pr-58/". 151 production paths without a page are in `route-absences.json`, and 24 are aged-out personnel pages.
- `builds/6bcc15cb6a601dca9dfb0f35d9c3026380377d4a/build/release.json` is in the preview release-data bucket. The home page carries `data-release-id` for this commit and `data-data-version="000016"`.
- Preview-only Terraform apply (with `restrict-forms-origin`): 3 added, 5 changed, 1 replaced (`aws_lambda_permission.forms_api_function_url_preview`). `aws_cloudfront_function.viewer_response` changed only in a comment; no production distribution uses it.
- Task 6.2 and the live checks of task 7.1: 200 for `/`, `/about/` and `/tx/` from this commit. 301 with the stored target and every query value for three listed redirects, for a path without the trailing slash, with `Range: bytes=0-1023`, and twice from the cache. After a target change and an invalidation, a request with the earlier validators got a 301 to the new target. A page replaced in place was served. 404 for a path with no file, `/.env`, `/api/.env`, `/api/forms/.env`, `/builds/x`, `/data/`, `/evidence/` and `/pr-58/index.html`. Every 200, 301 and 404 carries `X-Robots-Tag: noindex, nofollow`; `www` does not. `robots.txt` disallows everything. `/api/forms/submit` answered `OPTIONS` with 204 and `PUT` with 405. The test files were removed and their path returns 404.
- Task 7.11: `npm run redirects:check -- https://pr-58.preview.policeconduct.org .release/redirect-build/pr-58.json`: exit 0 in 1 h 31 min, 25,647 checked, 0 failed.
- `gfn.preview.policeconduct.org` returns 200 with the same page as before. `www` returns 200 from its own commit.
- Task 7.1 stays open for the preview store, whose deletion goes with the production cutover.

## PR head `a9fe959`, 2026-12-11

Commit `a9fe9599b5476c180a8d84ad0001060f00475008`, PR 58. Data version `000017`.

- Task 6.8: `npm run validate` on Node 26.13.1: exit 0. Node suites 594 passed, 0 failed, 0 skipped. Playwright 288 passed, 0 skipped. Astro checked 377 files with 0 errors, warnings or hints. Schema contract passed for 37 tables. OpenSpec 52 passed, 0 failed. Personal-data scan: 0 findings.
- `PR_NUMBER=58 npm run deploy -- preview`: exit 0. 176,490 pages; 25,647 redirects, all carried, 0 with a new target, 0 added, 0 dropped; "Wrote 25647 and deleted 0 redirects in pr-58/". 151 production paths without a page are in `route-absences.json`, and 24 are aged-out personnel pages.
- The live checks of task 7.1 gave the same results as for `6bcc15c`, with `x-amz-meta-build-commit` and `data-release-id` naming this commit.
- CI passes on this head.

## Cutover and production checks, 2026-12-17 and 2026-12-18

The cutover ran from `main` at `f7c64b9` (PR #58 merged); `release-hosts/verify.md`, "Cutover evidence", has the steps and counts.

- Task 7.12: `npm run deploy -- prod` derived and wrote 25,647 redirects (all carried; 0 added, 0 dropped; 149 paths without a page listed in `route-absences.json`; 24 aged out). `npm run redirects:check -- https://www.policeconduct.org` with `--limit 50`: 50 checked, 0 failed; without the limit: 25,647 checked, 0 failed. `https://www.policeconduct.org/` returns 200. A missing path returns 404 with the title "Page Not Found". A query string is kept: `/civil-litigation/mn/?page=2&q=a` returns 301 to `/mn/?q=a&page=2`, and `/civil-litigation/mn/abdullah-v-lepinski-mnd-0-23-cv-00121/?utm_source=x` returns 301 to `/civil-cases/abdullah-v-lepinski-mnd-0-23-cv-00121/?utm_source=x`. The deletion of the `r:` keys and `<live>/build/` is task 6.7.
- Task 6.1: after promotion, KVS `current` is `f7c64b9408afa833bea3b243d34930fd8fbb3e64`, and `https://www.policeconduct.org/` serves `data-release-id="f7c64b9408afa833bea3b243d34930fd8fbb3e64"`, not the HTML of the previous release.
- Task 6.5: PR #58 closed on 2026-12-17; `cleanup-preview.yml` ran with success at 03:54 UTC. The preview bucket holds no `pr-58/`, and `https://pr-58.preview.policeconduct.org/` returns 404. `gfn/` and both production folders (`2c594baf…/`, `f7c64b9…/`) remain.
- Task 6.6: `openspec/changes/publish-release-news/specs/release-deployment` does not exist; that change's only spec is `release-page-updates`.
- Task 7.1: the preview store is gone. `aws cloudfront list-key-value-stores` lists one store, `policeconduct-site-redirects` (production). The bare `preview.policeconduct.org` has no `A` or `AAAA` record.
- Task 7.13: done on branch `remove-redirect-question`; every page on `www` carries its identifier in its ld+json (checked on `/tx/` and an agency page).

Task 6.4, second production deploy of `f7c64b9` from `main`, 2026-12-18:

- Before: the live folder held 215,008 objects; `builds/f7c64b9…/` held only `build/release.json` (`dataVersion` 000021); `builds/f7c64b9…/data/` holds no objects under the one-folder-per-release layout, so its ETag comparison covers an empty set.
- `npm run deploy -- prod` built and derived the set (25,647 carried, 0 added, 0 dropped), and `upload-release.sh` synced the pages with `--delete`, which removed all 25,647 redirect files and `_redirect-map.json`. The redirect write then stopped at `release-files.mjs --verify`, because Finder had written `dist/.DS_Store` after the build (the cause PR #62 removes). Old URLs returned 404 on `www` from 10:12 to 11:39 UTC; current pages were served throughout.
- Restored by `build-redirects.mjs f7c64b9… --write` from the saved, checked set: wrote 25,647. `npm run redirects:check -- https://www.policeconduct.org .release/redirect-build/f7c64b9….json`: 25,647 checked, 0 failed.
- After: the live folder equals `dist/` (189,360 files) plus the redirect set (25,648 objects): 0 extra, 0 missing. Every page ETag equals its value before the second deploy, and `release.json` is unchanged (`dataVersion` 000021): the database did not change between the builds, so replacing changed files was not exercised. After this run the owner ruled that a production deploy writes only a new folder (2026-12-18); 6.4 now checks that rule.
- This happens only when a deploy writes into the folder `www` already serves, as 6.4 does. A normal release goes into a new commit folder that `www` does not serve until promotion, so a failure between the page sync and the redirect write leaves `www` unchanged.

Not done: 6.3, which runs after the next production release (owner decision, 2026-12-18): `2c594baf…` predates `release.json` and cannot be promoted, so the first promotable earlier release is `f7c64b9…` once a newer release is live.

## Production deploys write only a new folder, 2026-12-18

Owner decision: `npm run deploy -- prod` never writes into an existing folder. `scripts/require-new-release-folder.sh` runs in `deploy.sh` before the build and in `upload-release.sh` before the upload. Manual changes to an existing folder remain the owner's choice.

- Against the production buckets: `require-new-release-folder.sh f7c64b9…` exits 1 ("…/f7c64b9…/ already exists. A production release always goes into a new folder: deploy a new commit."); a commit with no folder exits 0.
- `scripts/deploy-release-guard.test.mjs`: 26 passed, including an existing site folder, an existing build folder and `--skip-build`, each stopping before any build, derive or upload; previews are not checked.

## Rollback window closed, 2026-12-18

Owner decision: no return to the old router.

- Production key store: deleted the 32,426 `r:2c594baf…:` keys in batches of 50 with the store ETag. `aws cloudfront-keyvaluestore list-keys` now returns one key, `current` = `f7c64b9408afa833bea3b243d34930fd8fbb3e64`.
- `s3://policeconduct-site-942370948729/2c594baf…/build/`: `aws s3 rm --recursive`, then `scripts/delete-noncurrent-s3-versions.sh --folder 2c594baf…/build --execute` deleted 188,094 noncurrent entries. The prefix lists 0 objects and 0 versions. The release's own folder stays: `2c594baf…/index.html` exists and `https://2c594baf….release.policeconduct.org/` returns 200.
- After both: `https://www.policeconduct.org/` 200; a missing page 404; `/civil-litigation/mn/?page=2&q=a` 301 to `/mn/?q=a&page=2`.

## Final verification

Not yet run. Record for the final head: commit SHA, the redirect cutover steps, the first redirect build's counts and `r:` key counts (tasks 6.7 and 7.12), the live checks (tasks 7.1 and 7.12), `npm run test:redirects` and `npm run validate` with exit codes and test counts, and `npx openspec validate atomic-sha-deploys`.

## Production release e79d54c and rollback test (6.3), 2026-12-18 and 2026-12-19

`main` at `e79d54c461cc61701faab2b34849487767d7ff51`. `npm run deploy -- prod` exit 0: "Built release e79d54c…", "25647 redirects: 25647 carried (0 with a new target), 0 added. 0 dropped.", "Wrote 25647 and deleted 0 redirects in e79d54c…/", "Published e79d54c… for prod." The folder check passed: `e79d54c…/` was new. `builds/e79d54c…/build/release.json`: `{"commit":"e79d54c…","branch":"main","pr":null,"dataVersion":"000021"}`.

On `www` after the release: `/`, `/tx/`, `/about/` and `/personnel/james-markham-v-7635c7/` 200; `/nope-xyz/` 404; `/civil-litigation/mn/?page=2&q=a` 301 to `/mn/?q=a&page=2`. `npm run redirects:check -- https://www.policeconduct.org .release/redirect-build/e79d54c….json`: 25647 checked, 0 failed.

Rollback, 2026-12-19 03:22 UTC. `npm run deploy:promote -- f7c64b9…`, then polling `x-amz-meta-build-commit` on `/`:

| Check                                                                | On `f7c64b9…`                           | On `e79d54c…` again            |
| -------------------------------------------------------------------- | --------------------------------------- | ------------------------------ |
| `/` serves the promoted commit after                                 | 33 s                                    | 5 s                            |
| `/`, `/tx/`                                                          | 200                                     | 200                            |
| `/nope-xyz/`                                                         | 404                                     | 404                            |
| `/civil-litigation/mn/?page=2&q=…`                                   | 301, `/mn/?q=…&page=2`                  | 301, `/mn/?q=…&page=2`         |
| `/personnel/james-markham-v-7635c7/` `build-commit` and Arrests card | `f7c64b9…`, "Available" (before PR #67) | `e79d54c…`, "Recorded arrests" |

Pages are served `cache-control: no-cache`. The switch reaches edge servers at different times: up to about 30 s after a promote, one page can come from the old release and the next from the new one. Each response is a whole page from one release. At 03:23 UTC `/`, `/tx/`, `/about/`, the personnel page and `/civil-cases/lotts-v-city-of-irving-et-al-3-25-cv-03329-s-bn-n-d-tex-2025/` all serve `e79d54c…`.

Task 6.3 is complete.
