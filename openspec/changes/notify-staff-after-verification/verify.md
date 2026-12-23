## Verification

### PR #29 (merged 2026-10-25, `b1e12ad`)

- Forms API Lambda unit suite passed, including the tests that received and unexpected events do not notify staff and that verified events still do. Browser tests did not run, so the full suite was not green at merge.

### Final head (task 1.9)

- 2026-12-23, commit `aaaec18` (branch `personnel-section-order`), Node v26.15.1: every `npm run validate` stage except `test:e2e` was run one at a time and exited 0: `format:check`; `lint`; `validate:types` (0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1654 files, 0 findings); `test:contacts` 2, `test:annotations` 17, `test:analytics-config` 19, `test:client` 62, `test:redirects` 141, `test:media` 3, `test:lambda` 81, `test:css` 8, `test:personal-data` 16, `test:data` 46, `test:coverage` 59, `test:infra` 166, `test:audit` 16 pass, each with 0 fail and 0 skipped. `test:e2e` was not run: it starts the dev server, which refreshes the site projections in the shared local database, and another worktree was running tests against that database. Task 1.9 stays open until the full command runs.
- Commit: [SHA]. Branch: [branch]. Runtime: Node [version from `mise.toml`]; `npm ci` matched the lockfile.
- `npm run validate`: exit [code]. Stages: [each stage and result]. Tests: [counts]. Skipped: [each skip and reason, or none].
- Tasks 1.5 and 1.6 tests (`node --test` in `lambdas/forms-api`, 2026-12-23, branch `personnel-section-order`: 81 tests, 81 pass, 0 skipped): `status write fails` pass; `used-record write fails` pass; `submitting a form does not notify staff before confirmation` pass. Before the task 1.5 code change, `status write fails` and `used-record write fails` failed and the third test passed.
- Warnings and hints: [each one and its disposition, or none].
- CI for this head: [status and link].

### Production (tasks 2.1-2.5)

- 2026-11-18: the owner applied `infrastructure/submission-notifications` (plan at `ddl-openspec` head `1c1bb48`: 0 to add, 2 to change, 0 to destroy; see `openspec/changes/retire-daily-delivery-probe/verify.md`) and `infrastructure/bootstrap-policeconduct`. Topic ARN check pending (task 2.4).
- Task 2.3 deploy: [`main` commit; `index.mjs` sha256 the script printed; deployed `index.mjs` sha256 for preview and for production].
- Task 2.4 topic ARN: [the `submission_notifications_topic_arn` output; the value on each forms Lambda].
- Task 2.5 synthetic preview: [each pass item; the notification receipt key; no request content].
