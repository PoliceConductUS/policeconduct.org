# Verify: retain-recaptcha-assessment-results

## Head and runtime

- Validated head: `67792b243cba1c3da41f6f1d35b82452cee50e9d` (branch `personnel-section-order`). Later commits on this branch touch only this file and the 4.1 box in `tasks.md`.
- Runtime: `mise exec -- node --version` = v26.15.1 (`mise.toml`). `npm ls --depth=0` exit 0 against `package-lock.json`. `test:lambda` runs `npm ci --omit=dev` in the nested forms-api package from its lockfile.

## Command

`mise exec -- npm run validate`: exit 0.

| Stage                          | Outcome                                                                                                                 |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `format:check`                 | pass (the first run on `a7f39aa` failed on `design.md` formatting; fixed in `67792b2`, then the full command was rerun) |
| `lint` (`lint:es`, `lint:sql`) | pass                                                                                                                    |
| `validate:types`               | 385 files: 0 errors, 0 warnings, 0 hints                                                                                |
| `validate:shell`               | pass                                                                                                                    |
| `validate:schema`              | pass, 37 public tables (read only)                                                                                      |
| `validate:openspec`            | 53 passed, 0 failed, no warnings                                                                                        |
| `scan:personal-data`           | 1651 files, 0 findings                                                                                                  |
| `test:contacts`                | 2 pass, 0 fail, 0 skipped                                                                                               |
| `test:annotations`             | 17 pass, 0 fail, 0 skipped                                                                                              |
| `test:analytics-config`        | 19 pass, 0 fail, 0 skipped                                                                                              |
| `test:client`                  | 62 pass, 0 fail, 0 skipped                                                                                              |
| `test:redirects`               | 141 pass, 0 fail, 0 skipped                                                                                             |
| `test:media`                   | 3 pass, 0 fail, 0 skipped                                                                                               |
| `test:lambda`                  | 71 pass, 0 fail, 0 skipped (`index.test.mjs`, `recaptcha-config.test.mjs`, `dependency-runtime.test.mjs`)               |
| `test:css`                     | 8 pass, 0 fail, 0 skipped                                                                                               |
| `test:personal-data`           | 16 pass, 0 fail, 0 skipped                                                                                              |
| `test:data`                    | 46 pass, 0 fail, 0 skipped                                                                                              |
| `test:coverage`                | 59 pass, 0 fail, 0 skipped                                                                                              |
| `test:e2e`                     | 292 passed, 0 failed, 0 skipped                                                                                         |
| `test:infra`                   | 166 pass, 0 fail, 0 skipped                                                                                             |
| `test:audit`                   | 8 pass, 0 fail, 0 skipped                                                                                               |

## Warnings

- 63 `"label":"router","level":"warn"` lines in `test:e2e`: the 404-probe router warnings the owner ruled expected (2026-12-22).
- No other warning or hint.

## Task checks

- TDD: the 11 new tests in `index.test.mjs` and the 5 in `recaptcha-config.test.mjs` failed before `index.mjs` changed and pass after it.
- `recaptcha-config.test.mjs` runs with Sentry enabled (fake DSN; an event processor drops every event, so nothing is sent). It shows that missing `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY` and `RECAPTCHA_MIN_SCORE=high` (with or without a token) return 500, log `forms.request.error`, report once to Sentry, log no `forms.submit.recaptcha_failed`, and store nothing. A client-build failure logs `forms.submit.recaptcha_failed` (`operational`, error), then `forms.request.error`, then returns 500.
- No token, site key or rejected `data` value appears in stored objects or log lines (asserted).
- No Terraform, threshold, rate-limit or dependency change. Nothing deployed. No writes to the shared DB.

## CI

The branch was pushed by `git town sync`. This run did not check CI status for the head.
