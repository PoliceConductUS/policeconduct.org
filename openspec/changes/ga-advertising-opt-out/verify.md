## Merge state (recorded 2026-11-19)

- Merged to main in d6c17a66857d6bc8c6f4605462c16f047f99b808 (PR #44, 2026-11-15); consent dialog polish in dc5b38c9e8c4536d37729d69fc0c27a9d5b5220d (PR #52, 2026-11-16).
- CI for PR #44 head (`gh pr checks 44`): every check passed (CodeQL, Analyze JavaScript/TypeScript, Scan for personal data, coverage-javascript, upload-coverage-javascript, copilot-setup-steps, cleanup).
- CI for PR #52 head (`gh pr checks 52`): every check passed (CodeQL, Analyze JavaScript/TypeScript, Scan for personal data, coverage-javascript, upload-coverage-javascript, cleanup).

## Verification <YYYY-MM-DD>, commit <full SHA>

Fill this section from a fresh run on the final head of the follow-up PR.

- Runtime: Node 26.13.1 (mise.toml); npm ci; installed versions match package-lock.json.
- Database: before npm run validate, the local database had all migrations applied (npx supabase migration up); it was not reset.
- `npm run validate`: exit <code>; stages <each stage and outcome>; tests <counts>; skipped <count and reason each>; warnings <each and disposition>.
- Consent e2e tests in tests/e2e/analytics.spec.mjs: <test names>, <pass counts>.
- Google requests are intercepted in these tests, so they check our code, not Google's real cookies or network traffic. Deployed checks: see tasks.md.
- Follow-up PR: PR #70 (personnel-section-order); CI <result for final head, once the PR targets main>.
- policeconduct.org GA manual settings PR (config/analytics-manual.json): <link>.
- section1983.org GA manual settings PR (config/analytics-manual.json): <link>.
- section1983.org PR: <link>; CI <result for final head>; dependency audit <result>.
- Deployed checks (after deploy), policeconduct.org: <per-state gcs, gcd, npa and cookies>; apex https://policeconduct.org/ redirect <status and Location>.
- Deployed checks (after deploy), section1983.org: <per-state gcs, gcd, npa and cookies>; apex https://section1983.org/ redirect <status and Location, or canonical host>.

## Verification 2026-12-23, policeconduct.org follow-up

- Head `2ba8ab72179aa719943ecad857c115685edeed18`, branch
  `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`).
  `npm ci` was not rerun and no migration was applied; the installed
  `node_modules` and the shared local database were used as they were.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types`
  (388 files, 0 errors, 0 warnings, 0 hints); `validate:shell`;
  `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0
  failed); `scan:personal-data` (1655 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0;
  `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects`
  141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0;
  `test:personal-data` 16/0/0; `test:data` 46/0/0; `test:coverage` 59/0/0;
  `test:e2e` 308 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0;
  `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was
  found") from e2e tests that request a path with no page on purpose; expected
  (owner, 2026-12-22). Two `console.error` lines come from tests that mock a
  failed form submission and a failed confirmation email. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built
  site was served; the search tests build their Pagefind index in the test.
- Consent e2e tests in `tests/e2e/analytics.spec.mjs` (52 tests, all passed).
  New in this work: six button tests ("Allow all", four "Save preferences"
  cases, "Decline all": each checks all four consent keys and both advertising
  flags); "the dialog says what each button does and what Advertising allows";
  "a failed save removes the earlier saved choice"; "Save preferences returns
  focus to Your privacy choices"; "a choice made or cleared in one tab applies
  in the other tab"; four "the stored value ... counts as no choice" cases;
  and one notice test each for the cookie and privacy notices.
- Seen failing before the code change: the dialog text test, the failed-save
  test, the bare `granted` stored value, and both notice tests. The button,
  focus, cross-tab and other invalid-value tests passed on their first run:
  that behavior was already in the code.
- `scripts/release-id.test.mjs` passed on its first run: `release-id.js`
  already failed with no release ID and no git commit. The footer no longer has
  a code path that prints "unknown"; no full build was run to search built
  pages.
- `config/analytics.json` now holds `GOOGLE_SIGNALS_ENABLED`. It has not been
  applied: `analytics:apply`, `analytics:push` and `analytics:compare` were not
  run. Until the apply after promotion, `analytics:compare` will report this as
  drift. The CLI test that reads this file now picks the opposite state as its
  drifted value.
- Not done here: `npm ci`, `npx supabase migration up`, the Google Signals
  apply, the GA Admin settings, CI for the final head, deployed checks and
  every section1983.org task.

## Verification 2026-12-23, final head (Validation task)

The Validation task named Node 26.13.1 and `npx supabase migration up`. `mise.toml` pins Node 26.15.1, and policeconduct.org holds no migrations (the schema is intake's), so the task text was corrected under the owner's ruling of 2026-12-23 ("fix design drift").

- Head `5ff27cece401d356bb9df5b79db07b280c83eb2a`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0; `npm ls` exits 0. No migration was applied; the shared local database was used as it was.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (395 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1663 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 52/0/0; `test:coverage` 59/0/0; `test:e2e` 319 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (9.3m)": one test in that file visits every case page with a stored summary. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the 15 tests of `tests/e2e/site-search.spec.ts` ran and passed, and the masthead tests build their Pagefind index in the test.
- CI: `gh pr checks 70` reported no checks. PR #70's base is `release-e79d54c-evidence`, and the CodeQL, Personal Data Scan and Code Coverage workflows run only for pull requests to `main` and pushes to `main`.
- Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` files is the final head.
- Consent e2e tests in `tests/e2e/analytics.spec.mjs` ran in this run and passed.
- Still open: CI for PR #70's final head (it runs once the pull request targets `main`), the Google Signals apply, the GA Admin settings, the deployed checks and every section1983.org task.

## Record of 2026-12-24: CI on PR #70

PR #70 targets `main` since 2026-12-24, so its checks run. On head `1c082f8e1882b9d84e358dc5fc22fcb107dcd7ab`, `gh pr checks 70` lists seven checks, each `pass`:

- CodeQL (`Analyze JavaScript/TypeScript`): `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668455164. The `CodeQL` check reads "No new alerts in code changed by this pull request": https://github.com/PoliceConductUS/policeconduct.org/runs/159715013468.
- CodeQL - Code Quality (`Analyze (javascript-typescript)`): `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668449357.
- Personal Data Scan (`Scan for personal data`): `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668455090.
- Code Coverage (`coverage-javascript`, `upload-coverage-javascript`): each `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668455025.
- Copilot Setup Steps (`copilot-setup-steps`): `success`, https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51668455030.

This closes the "CI for PR #70's final head" item of the 2026-12-23 list above. Still open: the Google Signals apply, the GA Admin settings, the deployed checks and every section1983.org task.

On the validated head `89830e5799cecb7c5087b96d7502e64d430e863f` (2026-12-24; `mise exec -- npm run validate` exit 0, record in `openspec/changes/fix-pr-checks/verify.md`), the same seven checks each `pass`: CodeQL https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669579685; CodeQL - Code Quality https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669571823; Personal Data Scan https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669579639; Code Coverage https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669579724; Copilot Setup Steps https://github.com/PoliceConductUS/policeconduct.org/actions/runs/51669580028.
