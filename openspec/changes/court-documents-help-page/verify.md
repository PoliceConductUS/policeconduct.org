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
