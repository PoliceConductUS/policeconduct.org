# Verify: retain-recaptcha-assessment-results

## Head and runtime

- Validated head: `d6d6bea12459b87ba4fffd079e819a60f7b0bc22` (branch `personnel-section-order`). `5742af7` and later commits are docs-only (`verify.md`, plus the `design.md` before-state label in `5742af7`) on top of the validated `d6d6bea` (owner ruling 2026-12-22: validated head plus `verify.md`-only commits is the final head).
- Runtime: `mise exec -- node --version` = v26.15.1 (`mise.toml`). `npm ci` exit 0; `npm ls --all` exit 0 against `package-lock.json`. `test:lambda` runs `npm ci --omit=dev` in the nested forms-api package from its lockfile.

## Command

`mise exec -- npm run validate`: exit 0.

| Stage                          | Outcome                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `format:check`                 | pass (an earlier run on `a7f39aa` failed on `design.md` formatting; fixed in `67792b2`)                   |
| `lint` (`lint:es`, `lint:sql`) | pass                                                                                                      |
| `validate:types`               | 385 files: 0 errors, 0 warnings, 0 hints                                                                  |
| `validate:shell`               | pass                                                                                                      |
| `validate:schema`              | pass, 37 public tables (read only)                                                                        |
| `validate:openspec`            | 53 passed, 0 failed, no warnings                                                                          |
| `scan:personal-data`           | 1652 files, 0 findings                                                                                    |
| `test:contacts`                | 2 pass, 0 fail, 0 skipped                                                                                 |
| `test:annotations`             | 17 pass, 0 fail, 0 skipped                                                                                |
| `test:analytics-config`        | 19 pass, 0 fail, 0 skipped                                                                                |
| `test:client`                  | 62 pass, 0 fail, 0 skipped                                                                                |
| `test:redirects`               | 141 pass, 0 fail, 0 skipped                                                                               |
| `test:media`                   | 3 pass, 0 fail, 0 skipped                                                                                 |
| `test:lambda`                  | 79 pass, 0 fail, 0 skipped (`index.test.mjs`, `recaptcha-config.test.mjs`, `dependency-runtime.test.mjs`) |
| `test:css`                     | 8 pass, 0 fail, 0 skipped                                                                                 |
| `test:personal-data`           | 16 pass, 0 fail, 0 skipped                                                                                |
| `test:data`                    | 46 pass, 0 fail, 0 skipped                                                                                |
| `test:coverage`                | 59 pass, 0 fail, 0 skipped                                                                                |
| `test:e2e`                     | 292 passed, 0 failed, 0 skipped                                                                           |
| `test:infra`                   | 166 pass, 0 fail, 0 skipped                                                                               |
| `test:audit`                   | 8 pass, 0 fail, 0 skipped                                                                                 |

## Warnings

- 63 `"label":"router","level":"warn"` lines in `test:e2e`: the 404-probe router warnings the owner ruled expected (2026-12-22).
- Two `[console.error]` lines in `test:e2e` come from the e2e tests' own mocked submission and email failures.
- No other warning or hint.

## Task checks

- TDD: each test of new behavior failed before `index.mjs` changed: the 11 assessment tests in `index.test.mjs` at `a7f39aa`, the 7 tests in `recaptcha-config.test.mjs` (the client-build test, 4 missing-setting tests and 2 non-numeric `RECAPTCHA_MIN_SCORE` tests), the `Long` challenge time test, the token-redaction test and the low-score reasons test. Rerun against `a7f39aa^` (the code before this change, with the test files from `a7f39aa`): every one of the 11 assessment tests and all 5 `recaptcha-config.test.mjs` tests that file then held failed (client-build, 2 missing-setting, 2 `RECAPTCHA_MIN_SCORE`; the `RECAPTCHA_MIN_SCORE` tests were added in `a7f39aa`), including the site-key case, because the old code returned 400 for a missing `RECAPTCHA_SITE_KEY`. `fe91722` split each missing-setting test into with-token and without-token cases; a rerun (2026-12-23) of the current 7-test file, unchanged since `fe91722`, against `a7f39aa^` failed all 7. No config test passed first. The every-form test was added in `fe91722`, after the behavior it covers was built in `a7f39aa`, and passed on its first run. The `invalidReason` enum-name test failed (`3` logged, not `EXPIRED`) before `index.mjs` changed; the absent-`recaptchaToken` case covers behavior already built and passed on its first run.
- A low-score rejection logs Google's `reasons` as enum names when the assessment has them (asserted).
- Every form in `ALLOWED_FORM_NAMES` stores `recaptcha` with `expectedAction` `${formName}Submit` (asserted).
- `recaptcha-config.test.mjs` runs with Sentry enabled (fake DSN; an event processor drops every event, so nothing is sent). It shows that missing `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY` and `RECAPTCHA_MIN_SCORE=high` (with or without a token) return 500, log `forms.request.error`, report once to Sentry, log no `forms.submit.recaptcha_failed`, and store nothing. A client-build failure logs `forms.submit.recaptcha_failed` (`operational`, error), then `forms.request.error`, then returns 500.
- Asserted: the token is absent from every stored body and every log line in the accepted, rejection, provider-error and client-build tests; the site key (`fixture`) and `siteKey` are absent from the stored body; the site key is absent from log lines in the accepted, rejection and client-build tests; rejected `data` values are absent from log lines in the rejection and config tests. A provider error message has the token replaced with `[redacted]`.
- Earlier objects: no code in this repo reads a submission object back. Intake's `EnvelopeSchema` (intake repo) is `.passthrough()`; this repo has no test of it.
- No Terraform, threshold, rate-limit or dependency change. Nothing deployed. No writes to the shared DB.

## CI

PR #70 (base `release-e79d54c-evidence`) at `d6d6bea`: no checks reported. `gh pr checks 70` prints "no checks reported on the 'personnel-section-order' branch", and the commit has no check runs. Every workflow that checks an open PR's code (`codeql.yml`, `github-coverage.yml`, `personal-data-scan.yml`) is limited to `branches: [main]`, so it does not run for a PR whose base is a stacked branch. `cleanup-preview.yml` runs only when a PR closes, and `copilot-setup-steps.yml` only when its own file changes. CI runs when the stack reaches a PR into `main`.
