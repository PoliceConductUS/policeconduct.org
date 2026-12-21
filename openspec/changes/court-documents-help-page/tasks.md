## 1. Site

- [x] 1.1 Create `src/pages/help-center/court-documents/index.astro` with the page text, links and markup of the design, and its `_EGM.md`, which states: fixed text with no database reads; the title, breadcrumbs and sections; the four external links and `/donate/`; no fee amounts and no verification claims. Done when the spec scenarios "Visitor opens the page", "External links" and "Page text" hold.
- [x] 1.2 `src/pages/help-center/index.astro`: the fourth quick links row; update `src/pages/help-center/_EGM.md` (four rows, one with a link) and the page list in `src/pages/_EGM.md`. Done when the scenario "Help Center" holds.
- [x] 1.3 `src/layouts/SiteLayout.astro`: the footer link; update `src/layouts/EGM.md`. Done when the scenario "Footer" holds.
- [x] 1.4 `src/components/ComplaintSummaryUnavailable.astro`: the sentence for `missing_copy`; update `src/components/EGM.md`. Done when the scenarios "Case without a complaint copy" and "Case summary unavailable for another reason" hold.
- [x] 1.5 Tests:
  - `tests/e2e/content-pages-smoke.spec.ts`: the page and its heading in `contentPages`; the footer link and that it is the next item after "Help center"; the Help Center row and its link text.
  - In `tests/e2e/content-pages-smoke.spec.ts`, a test for `/help-center/court-documents/`: its links' `target`, `rel` and `aria-label`, visible text ending "(external)", no `target` on `/donate/`, the six section headings, and no "$" or "cents" in `main`.
  - `scripts/public-claims.test.mjs`: add `help-center/court-documents` to `pages`.
  - `scripts/ai-complaint-render.test.mjs`: the link is there for `missing_copy` and not for the other reasons.
  - Done when each new check fails without the change and passes with it.

## 2. Verification

- [ ] 2.1 `npm run validate`, the e2e tests of 1.5 and `npx openspec validate court-documents-help-page --strict` on the final commit. `verify.md` records the commit, the commands, their exit codes and test counts.
