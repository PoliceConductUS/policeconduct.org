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

- PR and final head SHA:
- CodeQL run and conclusion; alert #2 state:
- Personal Data Scan and Code Coverage runs and conclusions:
- Copilot Setup Steps `workflow_dispatch` run and conclusion:
- `mise exec -- npm run validate` against a built and served Pagefind index: exit code, counts for each suite, skips:
- Workflow list and the no-build/no-publish check (task 3.6, checked on branch `personnel-section-order` at `d9d1b5c`, 2026-12-23; `ls .github/workflows/` lists five files):
  - `cleanup-preview.yml` (on `pull_request` `closed`): assumes the preview AWS role and runs `node scripts/cleanup-preview.mjs`, which deletes the closed PR's `pr-<N>/` folder from the preview bucket (`aws s3 rm --recursive`) and invalidates the preview CloudFront distribution. This is the one allowed write.
  - `codeql.yml`: CodeQL `init` and `analyze` only.
  - `copilot-setup-steps.yml`: `npm ci` and `npx playwright install --with-deps`.
  - `github-coverage.yml`: `npm ci`, `npm run test:lambda`, then uploads and reports the coverage artifact.
  - `personal-data-scan.yml`: `node scripts/scan-personal-data.mjs` (diff and `--tracked`) and its unit test.
  - No workflow runs `astro build`, `npm run build`, `npm run build:site` or `npm run deploy`. No workflow other than `cleanup-preview.yml` configures AWS credentials, so none writes to S3. No workflow names a KeyValueStore; `grep -rniE "keyvaluestore|kvs" .github/workflows` finds nothing.
  - Tasks 3.1-3.5 are open, so the lines above this one have no evidence yet and task 3.6 stays unticked.
