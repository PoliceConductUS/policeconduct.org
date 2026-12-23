## Verification

### Tests

Four `node --test` tests run in `npm run test:client`:

- `scripts/ai-complaint-summary.test.mjs` "requires only rendered summary text and complaint link": a summary with only `summary` and `source.sourcePage` is accepted; extra metadata is kept; blank text and blank, missing or `javascript:` links are rejected.
- `scripts/ai-complaint-summary.test.mjs` "unavailability requires evidence and cannot contradict a completed summary".
- `scripts/ai-complaint-render.test.mjs` "renders escaped complaint narrative with a compact citation": HTML is escaped, the "Read the complaint" link uses `source.sourcePage`, and internal fields (confidence, hashes, retrieval, model, page references, procedural context) are not rendered.
- `scripts/ai-complaint-render.test.mjs` "missing-copy and processing states give honest copy and a donation link": all six reasons link to /donate/; only `missing_copy` says we do not have a copy; `available_unsummarized` shows its sentence and complaint link.

One Playwright test in `tests/e2e/civil-cases.spec.ts` visits every case with a stored summary and checks the heading, first paragraph and link, then visits one case with no summary and follows the Donate link. It does not visit `missing_copy` or `available_unsummarized` cases.

These tests describe the code before the open website tasks in tasks.md (labelled links, stored messages, no section for an unknown state). Update this section when those tasks are done.

### Website tasks done on 2026-12-23

Branch `personnel-section-order` (policeconduct.org).

- Minimal summary: the first test of `scripts/ai-complaint-render.test.mjs` also renders a summary with only `summary` and `source.sourcePage` and asserts the heading, the paragraph and the link href. It passed on its first run; the component already handled it.
- Section spacing: `tests/e2e/civil-cases.spec.ts` "case page sections are spaced 1.6rem apart and the facts section has no top padding" picks one published case page by query (`select p.path from public.page_path p where p.page_type = 'civil_case' and p.entity_kind = 'CivilCase' and p.status = 'published' order by p.entity_id limit 1`). It passed on its first run; the styles were already in `src/styles/civic-ledger.css`.
- No section when both columns are null: the code is changed (`src/pages/civil-cases/[slug]/index.astro` renders nothing for that state; the `unavailability` prop of `ComplaintSummaryUnavailable.astro` is non-null; `null` is gone from the reason loop). `astro check` reports 0 errors. The task stays open: its pass condition is the e2e both-null case, which belongs to a task blocked on intake, and `select count(*) from public.civil_cases where ai_complaint_summary is null and complaint_summary_unavailability is null` returned 0 in the local database, so no page in this state exists to visit. The both-null page has not been seen rendered.

### Final validation

Pending task "Final validation" in tasks.md. When it is done, record here, for both repositories (policeconduct.org and intake): repository, branch, full commit SHA, Node version from `mise.toml`, the `npm ci` lockfile check, the full validation command for that repository (`npm run validate` in policeconduct.org), its exit code, each stage outcome, test counts, skipped tests with their reason, and the warning dispositions.

policeconduct.org run, 2026-12-23. The website tasks blocked on intake are still open; their code is not written, so this run does not cover it. The intake run, the three case-page checks and the two-repository SHA record are not done.

- Head `84c7218a72e2dfb0fc25b672798f1b79351e59cb`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0. No migration was applied; the shared local database was used as it was.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (390 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1657 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 46/0/0; `test:coverage` 59/0/0; `test:e2e` 318 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (8.7m)": one test in that file visits every case page with a stored summary. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the search tests build their Pagefind index in the test.
- CI: `gh pr checks 70` reported no checks for this branch when this was recorded.
- Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` and `tasks.md` files is the final head.

Real source content stays private in the retained intake workspace.
