# Verification: court-documents-help-page

## 2026-12-20, commit 39f5099 (branch `personnel-section-order`)

Node v26.15.1 (mise). Run in the branch folder, which also holds the
uncommitted work of `personnel-training-pages`.

| Command                                                                           | Exit | Result                                                     |
| --------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------- |
| `npm run test:e2e -- tests/e2e/content-pages-smoke.spec.ts`                       | 0    | 9 passed                                                   |
| `node --test scripts/ai-complaint-render.test.mjs scripts/public-claims.test.mjs` | 0    | 22 passed                                                  |
| `npm run validate`                                                                | 1    | unit and contract stages passed; e2e 282 passed, 10 failed |

The 10 failed e2e tests are personnel profile pages and pages that link to
them. Each fails on "Personnel … has courses but no published training page",
raised by the uncommitted `personnel-training-pages` work, which needs the
training page rows that intake does not load yet. None is a page or link of
this change. Task 2.1 stays open until `npm run validate` passes on the final
commit of the branch.

EGM code review: passes 2 and 3 clean.

## 2026-12-23, final commit (task 2.1)

- Head `84c7218a72e2dfb0fc25b672798f1b79351e59cb`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0. No migration was applied; the shared local database was used as it was.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (390 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1657 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 46/0/0; `test:coverage` 59/0/0; `test:e2e` 318 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (8.7m)": one test in that file visits every case page with a stored summary. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the search tests build their Pagefind index in the test.
- CI: `gh pr checks 70` reported no checks for this branch when this was recorded.
- Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` and `tasks.md` files is the final head.
- The e2e tests of task 1.5 ran inside that `npm run validate`: all 9 tests of `tests/e2e/content-pages-smoke.spec.ts` passed, among them "loads /help-center/court-documents/ with its main heading", "links the footer to the court documents page after Help center", "lists the court documents page in the Help Center quick links" and "shows the court documents page's sections, links and no fee amounts". In `test:client`, `scripts/public-claims.test.mjs` "help-center/court-documents" and both tests of `scripts/ai-complaint-render.test.mjs` passed.
- `mise exec -- npx openspec validate court-documents-help-page --strict`: exit 0, "Change 'court-documents-help-page' is valid".
