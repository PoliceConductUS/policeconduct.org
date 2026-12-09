# Agency civil cases, pages 2 and up

## Overview

Static Astro page for the route `/[category]/[administrativeArea]/[place]/[agencySlug]/civil-cases/page/[...page]/`. It renders each page after the first of the agency's two civil-case lists, the agency's own cases and the cases from staff members' other jobs, through the shared `AgencyCivilCasesPage` component, the same component page 1 uses.

## Interface

- Route `/[category]/[administrativeArea]/[place]/[agencySlug]/civil-cases/page/[...page]/`; route params: `category`, `administrativeArea`, `place`, `agencySlug`, plus the rest param `page`. No props are read. `[[...page].astro:params: { ...agencyPath.params, page: String(pageNumber) },]`
- `getStaticPaths()` enumerates agencies with `loadAgencyLocationStaticPathsForTopic("civil-cases")`, loads each with `loadAgencyDetailByRouteParams(agencyPath.params)`, and returns params only: one entry per page number from 2 to `lastAgencyCivilCasesPage([buildAgencyCivilCaseRows(data).length, data.staffOtherJobCivilCases.length], PAGE_SIZE)`, so the longer list sets the last page. `PAGE_SIZE` comes from `#src/lib/pagination.js`. `[[...page].astro:const lastPage = lastAgencyCivilCasesPage(]` `[[...page].astro:data.staffOtherJobCivilCases.length,]`
- The `getStaticPaths()` body runs inside `timeBuildStep("agency civil case pagination static paths", ...)` from `#src/lib/build-timing.js`. `[[...page].astro:"agency civil case pagination static paths",]`
- The render parses `Astro.params.page` as a number, reloads the agency with `loadAgencyDetailByRouteParams(Astro.params)`, and renders `AgencyCivilCasesPage` with `currentPage`, `data`, `rows={buildAgencyCivilCaseRows(data)}` and `otherJobRows={data.staffOtherJobCivilCases}`. `AgencyCivilCasesPage` shows page `currentPage` of each list; see [../_EGM.md](../_EGM.md) for the two sections. `[[...page].astro:otherJobRows={data.staffOtherJobCivilCases}]` `[[...page].astro:const currentPage = Number(Astro.params.page);]` `[[...page].astro:currentPage={currentPage}]`

## Invariants

- Route identity and page data never travel through `getStaticPaths()` props. `[[...page].astro:// Enumerates params only.]`
- The page throws when `page` is not a whole number written without extra characters, or is less than 2; page 1 is served by `../index.astro`. `AgencyCivilCasesPage` throws when the page is past the last page. `[[...page].astro:Invalid civil cases page number]`

## Side Effects

- Build-time data loading: one `loadAgencyDetailByRouteParams` call per agency while static paths are built, and one more per rendered page. `[[...page].astro:const data = await loadAgencyDetailByRouteParams(agencyPath.params);]`
- Static path generation is wrapped in `timeBuildStep`. `[[...page].astro:return timeBuildStep(]`

## Verification

- Run: `npm run build`
