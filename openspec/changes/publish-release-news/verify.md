# Release news verification

## Heads under test

- Website: `ddl-openspec` at `6bcc15cb6a601dca9dfb0f35d9c3026380377d4a` (PR 58). `npm run validate` exit 0: Node suites 594 passed, Playwright 288 passed, 0 skipped. GitHub checks pass (CodeQL, personal-data scan, coverage).
- Intake: `site-data-from-intake` at `d2c1531` (PR 99). The commit hook's full suite passed, 2,696 tests. GitHub checks pass (`npm run validate`, CodeQL).

Fill in each row at the final head (task 7.9). The sections below record earlier runs: the website at commit `3cf5673` on `feat/publish-source-data-annotations` and Intake on `chore/agent-guardrails`. They do not carry their own dates or SHAs and must be rerun at the final heads.

| Repository | Branch                      | Full SHA | Node    | `npm ci` | `npm run validate` exit | CI run and status |
| ---------- | --------------------------- | -------- | ------- | -------- | ----------------------- | ----------------- |
| Website    | `ddl-openspec`              | —        | 26.13.1 | —        | —                       | —                 |
| Intake     | `main` at the merged commit | —        | —       | —        | —                       | —                 |

## Deployment folders (6.1, 6.2)

`node --test scripts/deploy-release-guard.test.mjs scripts/manage-release.test.mjs scripts/cloudfront-router.test.mjs` at `6bcc15c`: exit 0, 49 passed, 0 failed, 0 skipped. The cases cover the clean-repo guard ("successful builds bind the commit and data version ... failed builds cannot deploy"), the full-commit folder, main as an ordinary named preview, production-only uploads and their stop points, the root 404 page replaced only for production, promotion changing the served folder, and "no folder cannot change the live release".

## Website

A clean install with Node 26.13.1 installed 511 packages. Every installed version matched the lockfile. The complete `npm run validate` command exited zero against an isolated copy of the local corpus with the Intake migration applied.

| Check                                       | Result                                                            |
| ------------------------------------------- | ----------------------------------------------------------------- |
| Prettier, ESLint, SQLFluff and shell syntax | Passed                                                            |
| Astro type checks                           | 352 files, zero errors, warnings or hints                         |
| Database contract                           | 31 public tables passed                                           |
| OpenSpec                                    | 40 items passed                                                   |
| Personal-data scan                          | Zero findings, including a separate check of every changed file   |
| Node suites                                 | Passed, zero skips; record the final count (task 7.9)             |
| Playwright                                  | 216 tests passed, zero skips, including the served Pagefind index |
| Infrastructure                              | Terraform format and validation passed locally                    |

The setup check confirmed GitHub authentication and Docker availability. Its agent-workflow reminder was checked against the installed project workflow. Supabase CLI printed a newer-version notice while running the pinned project version.

## Intake

A clean install on Node 24.21.0 matched all 394 installed dependency versions to the lockfile. The isolated database ran the new migration. The focused SQLFluff check passed. The complete `npm run validate` command exited zero. Formatting, TypeScript, Vitest, compilation, generated-file reproducibility and OpenSpec all passed. All 1,970 tests in 195 files passed. OpenSpec validated 52 items. There were zero skipped tests.

## Discovery, publication and import rehearsal

- Actual Chromium navigated two search-results pages with fixture responses. The local source recorded an unavailable publisher, indexed supporting paragraphs and sent the extracted body to a local inference test endpoint. Ordinary Intake commands applied one article and two assignment links.
- The hosted discovery tests read paginated Search Console input, ignored generic landing pages, checked the free allowance and ten-new-URL boundary, and stopped on the first qualifying result. A cached hit required zero new URLs. A cited old original disqualified its current reprint.
- Two matched queries with 28 and 22 clicks produced one homepage story with 50 clicks. Tests covered the top-25 cutoff, shared stories across profiles, later ranking changes, missing position observations and the seven complete reporting days on either side of first visibility.
- A synthetic article with two officer-specific copies and one preferred original went through the standard Intake import. A second import generated no changes. Historical release and namespace cases exercised persistent article and relationship identities.
- (Earlier layout: this run used the build-written roster and page data, which the build no longer uploads; see design.md "Build and daily storage". Rerun at the final head under task 7.13.) Four actual Astro pages were compared with the publisher's output using the release roster and saved page data. Each profile displayed its supported copy. The agency displayed the article once and the homepage used the preferred source. IDs, dates, titles, summaries and order matched. The personnel-disabled build retained both assignment labels without links to absent profiles.
- Publisher, forms and routing tests exercised complete regeneration, escaped HTML, overlapping writes, a fresh runner after partial publication, cache refresh, old forms and separate preview releases. Private fixture body text and assignment notes were absent from rendered output.
- The workflow specifies 7 a.m. in `America/Chicago`. Local timezone checks covered both clock changes. Provider responses, inference and AWS operations used test services or fixtures.

## Rollout and archive

Task 4.2 remains open. Its checklist in tasks.md (API/router agreement, private-path 404s on the production, release and PR preview hosts, cache refresh of an original and an override, form `releaseId`, `dataVersion` and Forms API version) runs after 6.4. Enable the Intake schedule after these checks. Local tests do not exercise actual publisher access, production credentials, IAM or CloudFront propagation.

The release-page-updates delta remains in the active change pending rollout. The implementation has local validation evidence. No production deployment was performed for this verification. The 2026-11-18 `bootstrap-policeconduct` apply from `main` is recorded in design.md "Production cutover status".

## Publisher URL aliases

Earlier layout: these runs used a build-seeded `alias.json`. Only Daily writes `alias.json` now (design.md "Build and daily storage"). Rerun at the final head under task 7.13.

The local import rehearsal used a private release with three chained publisher URL keys, one unrelated record-kind mapping, two officer assignments and a 50-click homepage placement. All three Google source keys resolved to one canonical article. Importing a single-copy release and importing the original again produced zero new mutations. An ordinary four-page Astro build matched Daily’s renderer for each displayed URL, source identity, title, date, summary and assignment. The homepage showed the preferred original, the agency showed the story once and the two profiles showed their respective supporting copies. The alias file was present in private release data.

The website's complete local validation passed with 216 browser tests and zero skips; the Node count is recorded once, from the final run (task 7.9). Astro checked 352 files with zero errors, warnings or hints. The database contract passed for 31 tables. The news change also passed strict OpenSpec validation. A clean install on Node 26.13.1 matched all 511 installed versions to the lockfile. The deployment fixtures include the private alias file for preview and production. The production rollout remains a separate step.

### Files changed for publisher URL aliases

- `design.md`, `proposal.md`, `specs/release-page-updates/spec.md`, `plan.md`, `tasks.md` and this `verify.md` in the change directory describe the type-scoped handoff, its implementation and verification.
- `src/lib/data/coverage.ts` and `src/lib/data/release-news.ts` expose the imported occurrences to the release writer, select the displayed source ID and group the confirmed URL aliases.
- `scripts/write-release-news.mjs` and `scripts/upload-release.sh` produce the initial private alias file and require it when publishing a release.
- `scripts/release-news.test.mjs`, `scripts/deploy-release-guard.test.mjs` and `scripts/load-redirects.test.mjs` verify alias grouping, rendered source identities and complete release fixtures.

## Five daily terms and the seven-day wait

Superseded by 'Daily Google All discovery'. The Google All run did not repeat the five-term selection. The daily Action selected five of six supplied query/profile rows in descending impression order in an isolated run using the live SerpApi News tab. All five searches returned zero past-week links. Repeating the run against its saved test state issued zero search requests. The pilot used local roster records and sample traffic. It did not exercise production Search Console, publication or the full roster sweep.

The daily Action's integration tests exercise the free allowance, resuming pagination, multiple profiles for one term, the Chicago day boundary, empty responses and eligibility exactly 168 hours after the first successful page across a release change. The homepage test verifies the original pair clicks still contribute during cooldown.

## Daily Google All discovery

The daily Action now sends the original traffic term and the release roster’s quoted agency name and state. Its HTTP integration test covers a profile with two agencies, a repeated assignment, grouped OR alternatives, a single organic query, pagination and term history. The article test skips a blocked URL and an empty body before linking the following readable story.

A live isolated run with one supplied traffic row returned seven organic links on page one and zero on the next. None qualified. An immediate rerun issued zero provider searches. The run wrote no production pages.

## Cutover check on PR head `a9fe959` (task 6.3), 2026-12-11

- `npm run validate`: exit 0, 0 warnings, 0 skipped (`atomic-sha-deploys` verify.md, "PR head `a9fe959`"). CI passes on this head.
- In `infrastructure/bootstrap-policeconduct`: `terraform fmt -check -recursive` exit 0; `terraform validate` passed.
- Read-only plan against production (`PHASE=full scripts/apply.sh` with no input, so it stopped before applying): 7 to add, 11 to change, 5 to destroy. Every change is on the allowed list:
  - `release-hosts` 4.5: the two site certificate resources and the apex and `www` validation records are replaced; the `*.release` validation record and both `release_wildcard` records are added; `aws_cloudfront_distribution.site` and `aws_cloudfront_function.index_rewrite` are updated in place.
  - `atomic-sha-deploys` 7.1 and 7.7: `aws_s3_bucket_policy.site` drops the `*/build/*` and `*/override/*` reads; `aws_iam_role_policy.release_api` drops the store and `*/override/*` grants; `aws_iam_role_policy.github_actions_permissions` drops the preview store grant; `aws_cloudfront_function.preview_noindex`, unassociated since the preview headers policy replaced it, is destroyed; `aws_cloudfront_response_headers_policy.site_security_headers` changes only its comment.
  - `aws_lambda_function.forms_api_prod`, `forms_api_preview` and `release_api` are updated in place; `aws_iam_role_policy.forms_lambda_permissions` (7.11) and `intake_news` (7.12) are updated.
  - `aws_s3_object.preview_entrypoint["404.html"]` shows no drift.
- Intake `pageKey` returns `<id><path>index.html` on PR #99 (`d2c1531`). Intake `main` still returns the `build` and `override` keys, so this part passes when PR #99 merges. Task 6.3 stays open for it.
