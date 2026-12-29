# Verification

## PR #30 head, before merge (2026-10-26)

- 35 forms API tests passed. ESLint, OpenSpec validation, `terraform validate`, `terraform fmt`, shell syntax, and diff checks passed.
- `terraform plan` for `infrastructure/submission-notifications`: 0 to add, 1 to change, 16 to destroy. The change removed the `submissions/2` rule from the production submissions bucket. The plan did not change the preview bucket, so its notification rules already matched the code. The tasks.md section 3 bucket check covers both buckets.
- The 16 destroyed addresses:
  - `aws_lambda_function.canary` (`policeconduct-notification-canary`)
  - `aws_lambda_permission.canary`
  - `aws_cloudwatch_event_rule.canary` (`rate(1 day)`)
  - `aws_cloudwatch_event_target.canary`
  - `aws_iam_role.canary`
  - `aws_iam_role_policy.canary`
  - `aws_sns_topic.canary_alerts` (`policeconduct-notification-canary-alerts`)
  - `aws_sns_topic_subscription.canary_alerts` (one endpoint)
  - `aws_cloudwatch_metric_alarm.canary_delivery` (`policeconduct-notification-canary-delivery-failed`)
  - `aws_cloudwatch_metric_alarm.submissions_without_notification` (`policeconduct-submissions-without-notification`)
  - `aws_cloudwatch_log_metric_filter.notify["publish_failed"]`, `["topic_not_configured"]`, `["nobody_told"]`
  - `aws_cloudwatch_metric_alarm.notify["publish_failed"]`, `["topic_not_configured"]`, `["nobody_told"]` (`policeconduct-forms-api-prod-notify-*`; these AWS names now belong to the kept bootstrap `forms_api_prod_notify_failed` resources, so these six are checked by state only)

## After merge

- 2026-11-18, `ddl-openspec` head `1c1bb48`: `terraform plan` for `infrastructure/submission-notifications` shows 0 to add, 2 to change (tags, and a topic policy refresh with unchanged statements), 0 to destroy. None of the 16 addresses above are in state. The owner applied it the same day from that plan; the plan was made at `1c1bb48`, and no other commit for the apply is recorded.
- 2026-11-18: the owner applied `infrastructure/bootstrap-policeconduct`. That apply still kept the probe's log group; tasks.md section 2 removes it from `logs.tf` and section 3 applies that removal.
- 2026-11-18, head `1c1bb48`: `node --test` in `infrastructure/bootstrap-policeconduct/lambdas/forms-api/`: 48 tests, 48 pass, 0 skipped.

## Section 2 edits (2026-12-23, branch `personnel-section-order`)

Made on the stack's leaf branch, not on a child of `ddl-openspec`: PR #58 merged, and the owner ruled on 2026-12-22 that new work goes in the current leaf branch.

- `terraform -chdir=infrastructure/bootstrap-policeconduct validate`: `Success! The configuration is valid.` `terraform fmt -check` in that folder: no output.
- `git grep -n canary -- infrastructure/ .gitignore`: no match.
- `grep -n '"received"' index.mjs` in `lambdas/forms-api`: no match. `npx eslint` on `index.mjs` and `index.test.mjs`: no problems.
- `node --test` in `lambdas/forms-api`: 81 tests, 81 pass, 0 fail, 0 skipped. The gate loop `["received", "unexpected"]` and the CloudWatch alarm test are unchanged.
- `infrastructure/submission-notifications/EGM.md`: no line says the topic ARN is passed by the operator or that `scripts/terraform-outputs.mjs` does not read this root's outputs; every citation names text in the cited file.
- `terraform validate` was not run in `infrastructure/submission-notifications` (the folder has no provider cache in this checkout); its only `.tf` edit is one comment in `versions.tf`.
- Also fixed, found by the citation check: `infrastructure/EGM.md` said `intake-workspace` keeps local state and cited text that is no longer in its README; it now cites `intake-workspace/backend.tf`.
- Not done when this was recorded: the last section 2 task and sections 3 and 4. The last section 2 task named a new child branch of `ddl-openspec`; under the owner's ruling of 2026-12-23 ("fix design drift") it now names branch `personnel-section-order` and PR #70, where the edits are. Its `npm run validate` record is below. The merge is the owner's.

## `npm run validate` on the pull request head (section 2, 2026-12-23)

- Head `5ff27cece401d356bb9df5b79db07b280c83eb2a`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0; `npm ls` exits 0. No migration was applied; the shared local database was used as it was.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (395 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1663 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 52/0/0; `test:coverage` 59/0/0; `test:e2e` 319 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (9.3m)": one test in that file visits every case page with a stored summary. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the 15 tests of `tests/e2e/site-search.spec.ts` ran and passed, and the masthead tests build their Pagefind index in the test.
- CI: `gh pr checks 70` reported no checks. PR #70's base is `release-e79d54c-evidence`, and the CodeQL, Personal Data Scan and Code Coverage workflows run only for pull requests to `main` and pushes to `main`.
- Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` files is the final head.

## Pending

The merge of PR #70, `verify_commands`, AWS not-found checks, bootstrap apply that deletes the probe's log group, forms API deploy check, preview submission, and `npm run validate` on the final head (tasks.md sections 2 to 4).
