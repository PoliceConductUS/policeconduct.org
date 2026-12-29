## Verification

### PR #29 (merged 2026-10-25, `b1e12ad`)

- Forms API Lambda unit suite passed, including the tests that received and unexpected events do not notify staff and that verified events still do. Browser tests did not run, so the full suite was not green at merge.

### Final head (task 1.9)

- 2026-12-23, commit `aaaec18` (branch `personnel-section-order`), Node v26.15.1: every `npm run validate` stage except `test:e2e` was run one at a time and exited 0: `format:check`; `lint`; `validate:types` (0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1654 files, 0 findings); `test:contacts` 2, `test:annotations` 17, `test:analytics-config` 19, `test:client` 62, `test:redirects` 141, `test:media` 3, `test:lambda` 81, `test:css` 8, `test:personal-data` 16, `test:data` 46, `test:coverage` 59, `test:infra` 166, `test:audit` 16 pass, each with 0 fail and 0 skipped. `test:e2e` was not run: it starts the dev server, which refreshes the site projections in the shared local database, and another worktree was running tests against that database. Task 1.9 stays open until the full command runs.
- 2026-12-23, full run:
  - Head `84c7218a72e2dfb0fc25b672798f1b79351e59cb`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0. No migration was applied; the shared local database was used as it was.
  - Command: `mise exec -- npm run validate`, one command. Exit 0.
  - Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (390 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1657 files, 0 findings).
  - Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 46/0/0; `test:coverage` 59/0/0; `test:e2e` 318 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
  - Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (8.7m)": one test in that file visits every case page with a stored summary. No other warning.
  - `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the search tests build their Pagefind index in the test.
  - CI: `gh pr checks 70` reported no checks for this branch when this was recorded.
  - Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` and `tasks.md` files is the final head.
- Tasks 1.5 and 1.6 tests (`node --test` in `lambdas/forms-api`, 2026-12-23, branch `personnel-section-order`: 81 tests, 81 pass, 0 skipped): `status write fails` pass; `used-record write fails` pass; `submitting a form does not notify staff before confirmation` pass. Before the task 1.5 code change, `status write fails` and `used-record write fails` failed and the third test passed.
- In that full run, `test:lambda` reported `status write fails` pass, `used-record write fails` pass and `submitting a form does not notify staff before confirmation` pass (81 tests, 81 pass, 0 skipped).

### Production (tasks 2.1-2.5)

- 2026-11-18: the owner applied `infrastructure/submission-notifications` (plan at `ddl-openspec` head `1c1bb48`: 0 to add, 2 to change, 0 to destroy; see `openspec/changes/retire-daily-delivery-probe/verify.md`) and `infrastructure/bootstrap-policeconduct`. Topic ARN check pending (task 2.4).
- Task 2.3 deploy: [`main` commit; `index.mjs` sha256 the script printed; deployed `index.mjs` sha256 for preview and for production].
- Task 2.4 topic ARN: [the `submission_notifications_topic_arn` output; the value on each forms Lambda].
- Task 2.5 synthetic preview: [each pass item; the notification receipt key; no request content].
