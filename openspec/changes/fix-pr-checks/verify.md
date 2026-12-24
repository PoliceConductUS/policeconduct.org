# Verification

## Fixes

CodeQL on [PR #3](https://github.com/PoliceConductUS/policeconduct.org/pull/3) reported three findings. Two were script execution through the jump controls in `src/lib/client/site.js` and `mockups/civic-index-redesign/app.js`. Those were PR-only alerts. The third was `js/incomplete-hostname-regexp` in `scripts/audit-seo.mjs` (alert #2).

- **Jump controls.** `tests/e2e/jump-navigation.spec.ts` (added in 46732fc) injects a `javascript:` option and checks that it does not run, then checks that `/` opens. Its result on the final head is recorded under task 3.5. The test opens `/tx/`, so it needs a local server with the intake database (`npm run test:e2e`). No GitHub workflow runs it. In CI, only CodeQL covers this fix.
- **Robots sitemap check.** On 46732fc the hostname was escaped into a dynamic RegExp, and CodeQL still flagged it. 7f9f22f removes the RegExp. It parses each `Sitemap:` line and compares the URL, lowercased, with `https://www.policeconduct.org/sitemap-index.xml`. [Task 2.1: `scripts/audit-seo-checks.test.mjs` result]

## Workflows

- Copilot Setup Steps installs Node 26.13.1, runs `npm ci`, and installs the Playwright browsers. The invalid `npx run build` step was removed. GitHub describes setup steps as tool preparation ([Customize the agent environment](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/customize-the-agent-environment)).
- c7b954e deleted `.github/workflows/deploy-preview.yml`. CI has no database or intake data, and previews are published with `npm run deploy -- preview` (`scripts/deploy.sh`). `.github/workflows/cleanup-preview.yml` stays (see `design.md`).

## Follow-ups (tasks 2.1, 2.2, 2.4)

Commit `1b7f7f2` on branch `personnel-section-order` (2026-12-23).

- Task 2.1: `npm run test:audit`: 16 pass, 0 fail, 0 skipped. The eight `scripts/audit-seo-checks.test.mjs` cases pass; the file failed before `scripts/audit-seo-checks.mjs` existed. Every `[file:anchor]` citation in `scripts/EGM.md` names text in the cited file.
- Task 2.2: `grep -rn "deploy-preview.yml" .github` finds nothing.
- Task 2.4: `infrastructure/README.md` names one workflow file, `cleanup-preview.yml`, and has no line with "deploy workflows".

## Close-out evidence (task 3)

- PR and final head SHA (task 3.1): PR #70, https://github.com/PoliceConductUS/policeconduct.org/pull/70, branch `personnel-section-order`. Tasks 2.1, 2.2 and 2.4 are commit `1b7f7f2`. Validated head `5ff27cece401d356bb9df5b79db07b280c83eb2a` (2026-12-23). The task first named `ddl-openspec` and PR #58; PR #58 merged on 2026-12-17 without these commits, so the task text was corrected under the owner's ruling of 2026-12-23 ("fix design drift").
- CodeQL run and conclusion; alert #2 state (task 3.2, open): no CodeQL run exists for PR #70, because `codeql.yml` runs for pull requests to `main`, pushes to `main` and a weekly schedule, and PR #70's base is `release-e79d54c-evidence`. State on 2026-12-23, for reference only: the GitHub API reports alert #2 (`js/incomplete-hostname-regexp`, `scripts/audit-seo.mjs`) as `open`, with its most recent instance on `refs/heads/main` marked `fixed`; the other open alert is #1 (`js/polynomial-redos`, `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs`), which is in none of the files this task names. The latest CodeQL run on `main` (`e79d54c4`, schedule) concluded `success`: https://github.com/PoliceConductUS/policeconduct.org/actions/runs/50798077762.
- Personal Data Scan and Code Coverage runs and conclusions (task 3.3, open): neither ran for PR #70, for the same reason; both run for pull requests to `main` and pushes to `main`.
- Copilot Setup Steps `workflow_dispatch` run and conclusion (task 3.4, open): not started.
- `mise exec -- npm run validate` (task 3.5), 2026-12-23. The task first said "against a built and served Pagefind index"; `scripts/run-e2e.mjs` serves no built site, so the task, `plan.md`, the README merge checklist and the one clause of AGENTS.md "Validation Expectations" were corrected under the owner's ruling of 2026-12-23.
  - Head `5ff27cece401d356bb9df5b79db07b280c83eb2a`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0; `npm ls` exits 0. No migration was applied; the shared local database was used as it was.
  - Command: `mise exec -- npm run validate`, one command. Exit 0.
  - Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (395 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1663 files, 0 findings).
  - Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 52/0/0; `test:coverage` 59/0/0; `test:e2e` 319 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
  - Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (9.3m)": one test in that file visits every case page with a stored summary. No other warning.
  - `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the 15 tests of `tests/e2e/site-search.spec.ts` ran and passed, and the masthead tests build their Pagefind index in the test.
  - CI: `gh pr checks 70` reported no checks. PR #70's base is `release-e79d54c-evidence`, and the CodeQL, Personal Data Scan and Code Coverage workflows run only for pull requests to `main` and pushes to `main`.
  - Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` files is the final head.
- `mise exec -- npm run validate`, second run of 2026-12-23, after the owner's rulings of that day were implemented (the annotation link read from `site_annotation.record_url`, the neutral license card pill, and the records of the full build and the accessibility audit).
  - Head `db20993e`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`), npm 11.21.3. `mise exec -- npm ci` ran on `2bb98297` and exited 0; `db20993e` changes one test file and no dependency; `npm ls` exits 0. The shared local database holds intake's migrations through `20261223020000` (applied the same day from intake PR #107).
  - Command: `mise exec -- npm run validate`, one command. Exit 0. The run before it, on `2bb98297`, exited 1: two assertions in `scripts/civic-components-render.test.mjs` matched license card markup without the scope class the component's own styles now add; `db20993e` corrects the two patterns and keeps what they assert.
  - Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (395 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1663 files, 0 findings).
  - Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 52/0/0; `test:coverage` 59/0/0; `test:e2e` 319 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
  - Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (8.5m)". No other warning.
  - CI: `gh pr checks 70` reported no checks, for the reason given above.
  - Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` files is the final head.
- Workflow list and the no-build/no-publish check (task 3.6, checked on branch `personnel-section-order` at `d9d1b5c`, 2026-12-23, and unchanged at `5ff27ce`: `git diff --stat d9d1b5c 5ff27ce -- .github` is empty; `ls .github/workflows/` lists five files):
  - `cleanup-preview.yml` (on `pull_request` `closed`): assumes the preview AWS role and runs `node scripts/cleanup-preview.mjs`, which deletes the closed PR's `pr-<N>/` folder from the preview bucket (`aws s3 rm --recursive`) and invalidates the preview CloudFront distribution. This is the one allowed write.
  - `codeql.yml`: CodeQL `init` and `analyze` only.
  - `copilot-setup-steps.yml`: `npm ci` and `npx playwright install --with-deps`.
  - `github-coverage.yml`: `npm ci`, `npm run test:lambda`, then uploads and reports the coverage artifact.
  - `personal-data-scan.yml`: `node scripts/scan-personal-data.mjs` (diff and `--tracked`) and its unit test.
  - No workflow runs `astro build`, `npm run build`, `npm run build:site` or `npm run deploy`. No workflow other than `cleanup-preview.yml` configures AWS credentials, so none writes to S3. No workflow names a KeyValueStore; `grep -rniE "keyvaluestore|kvs" .github/workflows` finds nothing.
  - Tasks 3.2-3.4 are open, so task 3.6 stays unticked.

## Record of 2026-12-24: CI on PR #70 (tasks 3.2-3.4) and task 3.5 reopened

PR #70 targets `main` since 2026-12-24. PR #69 is closed and `release-e79d54c-evidence` is deleted; all its commits are in `personnel-section-order`. The earlier lines above that say no check ran describe 2026-12-23.

Head `1c082f8e1882b9d84e358dc5fc22fcb107dcd7ab`. `gh pr checks 70` lists seven checks, each `pass`:

- Task 3.2, CodeQL (`codeql.yml`, event `pull_request`, job `Analyze JavaScript/TypeScript`): `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668455164. The `CodeQL` check on the head reads "No new alerts in code changed by this pull request": https://github.com/PoliceConductUS/policeconduct.org/runs/159715013468. The analysis for `refs/pull/70/merge` holds 0 results. GitHub's code-quality run (`CodeQL - Code Quality`, job `Analyze (javascript-typescript)`) also concluded `success`: https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668449357.
  - `gh api repos/PoliceConductUS/policeconduct.org/code-scanning/alerts` lists three alerts: #16 `fixed`, #2 `open`, #1 `open`. The same call with `ref=refs/pull/70/merge` lists none. So no open alert has an instance in `src/lib/client/site.js`, `mockups/civic-index-redesign/app.js`, `scripts/audit-seo.mjs` or `scripts/audit-seo-checks.mjs` on this pull request's ref.
  - Alert #2 (`js/incomplete-hostname-regexp`, `scripts/audit-seo.mjs` line 11): state `open`, not dismissed. Its instances from `codeql.yml` are `fixed` on `refs/heads/main`, `refs/pull/3/merge` and `refs/pull/11/merge`. One instance stays `open`: `refs/heads/main` at commit `432adadc`, from an analysis that no longer runs, so nothing updates it. The alert was not dismissed.
  - Alert #1 (`js/polynomial-redos`, `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs`): state `open` for the same reason (one `open` instance on `refs/heads/main` at `432adadc` in category `/language:javascript-typescript`; the `codeql.yml` instance on `refs/heads/main` is `fixed`). PR #70 changes this file, and the analysis of the pull request reports no result in it.
- Task 3.3, Personal Data Scan (job `Scan for personal data`): `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668455090. Code Coverage (jobs `coverage-javascript` and `upload-coverage-javascript`): each `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668455025.
- Task 3.4, Copilot Setup Steps (job `copilot-setup-steps`, event `pull_request`): `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668455030. `copilot-setup-steps.yml` runs for a pull request that changes that file, and PR #70 changes its `node-version` line. No `workflow_dispatch` run was started; the task text now names the run that exists (owner's ruling of 2026-12-23, "fix design drift").
- Task 3.5 is open again. A commit of 2026-12-23 (`5ff27cec`) reworded the rule in AGENTS.md "Validation Expectations", the README merge checklist, this change's task 3.5 and `plan.md`, and `unify-header-search` task 6.1, so that search tests no longer had to run against a built and served Pagefind index. The owner objected on 2026-12-24, and the original wording is restored. Not met as written: `npm run test:e2e` runs the search tests against a development server with an index built inside the test; no automated run serves the built site. The validate runs recorded above stand as run records (exit 0, zero skips).
- Task 3.6 stays open because task 3.5 is open. The workflow list above is unchanged: `ls .github/workflows/` lists the same five files, and `git diff --stat d9d1b5c 1c082f8e -- .github` is empty.

## Record of 2026-12-24: validate and CI on head `89830e57`

- Head `89830e5799cecb7c5087b96d7502e64d430e863f`, branch `personnel-section-order` (PR #70), clean tree. It is `1c082f8e` plus two documentation commits: `5a9a661b` (the Pagefind rule restored) and `89830e57` (the record above). Node v26.15.1 (`mise.toml`); `npm ls` exits 0; no dependency changed since the last `npm ci`.
- Command: `mise exec -- npm run validate`, one command, first attempt. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (395 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1663 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 52/0/0; `test:coverage` 59/0/0; `test:e2e` 319 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (8.7m)". No other warning.
- Search tests: the 15 tests of `tests/e2e/site-search.spec.ts` ran against the development server with an index built inside the test. No built site was served, so this run does not meet task 3.5 as written.
- CI on `89830e57`: `gh pr checks 70` lists seven checks, each `pass`.
  - CodeQL: `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669579685. `CodeQL` check: https://github.com/PoliceConductUS/policeconduct.org/runs/159718890962. The analysis for `refs/pull/70/merge` holds 0 results, and the alert list for that ref is empty. Alert #2 is still `open` and was not dismissed.
  - CodeQL - Code Quality: `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669571823.
  - Personal Data Scan: `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669579639.
  - Code Coverage (`coverage-javascript`, `upload-coverage-javascript`): each `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669579724.
  - Copilot Setup Steps: `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669580028.
- Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` files is the final head.
