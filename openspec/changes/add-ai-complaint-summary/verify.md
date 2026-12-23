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

Real source content stays private in the retained intake workspace.
