# Federal agencies index (`src/pages/federal`)

## Overview

Static Astro page for the route `/federal/`. It loads every federal agency summary, builds a civic index model and hands it to one shared component. The page has no route params, no `getStaticPaths`, no pagination, no form and no client script of its own. The subdirectories hold the federal topic index pages and the per-agency pages.

## Interface

- Route `/federal/`: loads all federal agency summaries with `loadFederalAgencySummaries()` from `src/lib/data/federal-agencies.js`. `[index.astro:const federalAgencies = await loadFederalAgencySummaries();]`
- Builds the page model with `buildFederalCivicIndex(federalAgencies)` from `src/lib/data/federal-agencies.js`. `[index.astro:const model = buildFederalCivicIndex(federalAgencies);]`
- Renders `CivicIndexPage` from `src/components/CivicIndexPage.astro` with the props `model` and `site` (`Astro.site`). `[index.astro:<CivicIndexPage model={model} site={Astro.site} />]`
- The agency jump list has no "browse all" link; the agencies are listed on this page. `[../../lib/data/federal-agencies.ts:browse: null,]`
- [Federal agency detail (`[slug]`)](./[slug]/_EGM.md): per-agency page `/federal/{slug}/` and its topic pages.
- [Federal budget index (`budget`)](./budget/_EGM.md): route `/federal/budget/`.
- [Federal civil cases index (`civil-cases`)](./civil-cases/_EGM.md): route `/federal/civil-cases/`.
- [Federal liability costs index (`liability-costs`)](./liability-costs/_EGM.md): route `/federal/liability-costs/`.
- [Federal outcomes by income index (`outcomes-by-income`)](./outcomes-by-income/_EGM.md): route `/federal/outcomes-by-income/`.
- [Federal reports index (`reports`)](./reports/_EGM.md): route `/federal/reports/`.

## Invariants

- The federal agencies are the `public.site_federal_agency_page` rows with a published `public.page_path` row of page type `federal_agency`; each agency's link is that stored path. `[../../lib/data/federal-agencies.ts:on page.page_type = 'federal_agency']`
- Each federal agency's civil cases are the `public.site_civil_case_scope` rows with scope level `federal_agency` and the agency's page path as `scope_path`. `[../../lib/data/federal-agencies.ts:and scope.scope_level = 'federal_agency']`
- The civil case total counts each case once, even when the case is linked to more than one federal agency. `[../../lib/data/federal-agencies.ts:civilCases: distinctCivilCaseIds(federalAgencies).length,]`

## Side Effects

- Calls the `loadFederalAgencySummaries()` loader once per build of this page; any data access happens inside that loader. `[index.astro:loadFederalAgencySummaries,]`

## Verification

- Run: `npm run test:e2e`
