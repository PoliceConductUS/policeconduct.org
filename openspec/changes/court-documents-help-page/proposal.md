## Why

Intake, the separate program that builds this site's database, will link a CourtListener case to an officer only when it can read the case's complaint (the intake change `courtlistener-agency-search`, being designed now). CourtListener, a free website of court records, has the text of a complaint only when someone has bought it from PACER, the federal courts' paid website, and shared it. In a sample of 200 cases that intake's present matcher linked to officers on 2026-12-20, at least a third had no complaint text. The owner asked on 2026-12-20 for a page that tells visitors how to help get these documents.

## What Changes

- New page `/help-center/court-documents/`: what a complaint is, why some are missing, how RECAP, a free browser add-on, shares documents bought on PACER, how to get a case's missing complaint, what it costs, and that a donation helps too.
- Links to it: a new row in the Help Center's quick links table; a link in the footer's Support list, the next item after "Help center"; and a sentence on a case page whose complaint copy is missing.

## Capabilities

### New Capabilities

- `court-documents-help`: the page and the links to it.

## Impact

- Code: `src/pages/help-center/court-documents/index.astro` and its `_EGM.md` (new); `src/pages/help-center/index.astro`, `src/layouts/SiteLayout.astro`, `src/components/ComplaintSummaryUnavailable.astro`, and the `EGM.md` contracts of each; `tests/e2e/content-pages-smoke.spec.ts`, `scripts/ai-complaint-render.test.mjs` and `scripts/public-claims.test.mjs`.
- No database change. The page is fixed text, like the Help Center. It says nothing about any one case.
- `verify.md` records the checks.
- Goes out with the other changes of the `personnel-section-order` branch.
