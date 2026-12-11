# Agency civil cases topic page

## Overview

Static Astro page for the route `/[category]/[administrativeArea]/[place]/[agencySlug]/civil-cases/`. It renders page 1 of the agency's two civil-case lists, the agency's own cases and the cases from staff members' other jobs, through the shared `AgencyCivilCasesPage` component. Pages 2 and up live in `./page/` and use the same component, so every page has the same layout and columns.

## Interface

- Route `/[category]/[administrativeArea]/[place]/[agencySlug]/civil-cases/`; route params: `category`, `administrativeArea`, `place`, `agencySlug`. No props are read. `[index.astro:Astro.params]`
- `getStaticPaths()` returns `loadAgencyLocationStaticPathsForTopic("civil-cases")` from `#src/lib/data/agency-detail.js` unchanged. It yields an agency only when the agency's `page_path` row of page_type `topic` for `civil-cases/` is published. `[index.astro:return loadAgencyLocationStaticPathsForTopic("civil-cases");]` `[../../../../../../lib/data/agency-detail.ts:own page_path row (page_type 'topic') is published.]`
- The agency is reloaded on every render with `loadAgencyDetailByRouteParams(Astro.params)`. `[index.astro:const data = await loadAgencyDetailByRouteParams(Astro.params);]`
- Renders `AgencyCivilCasesPage` (`#src/components/AgencyCivilCasesPage.astro`) with `currentPage={1}`, `data`, `rows` from `buildAgencyCivilCaseRows(data)` (`#src/lib/data/agency-civil-case-rows.js`) and `otherJobRows={data.staffOtherJobCivilCases}`. `[index.astro:currentPage={1}]` `[index.astro:rows={buildAgencyCivilCaseRows(data)}]` `[index.astro:otherJobRows={data.staffOtherJobCivilCases}]`
- `AgencyCivilCasesPage` renders the own list as the section "Cases tied to this agency's personnel records" (columns Case, Cause number, Court, Filed, Outcome) when `rows` is not empty, then `AgencyStaffOtherJobCases` as the section "Cases from staff members' other jobs" (heading id `staff-other-job-cases`, columns Case, Cause number, Court, Filed, Outcome, Staff members) when `otherJobRows` is not empty, then `Pagination` when there is more than one page. `[../../../../../../components/AgencyCivilCasesPage.astro:Cases tied to this agency's personnel records]` `[../../../../../../components/AgencyStaffOtherJobCases.astro:<h2 id="staff-other-job-cases">Cases from staff members' other jobs</h2>]`
- Subdirectory: [page](./page/_EGM.md) - pages 2 and up of both lists.

## Invariants

- Both lists share one page control: page N shows rows `(N-1)*PAGE_SIZE` to `N*PAGE_SIZE` of each list, and the last page is set by the longer list (`lastAgencyCivilCasesPage`). Later pages are at `civil-cases/page/{n}/`. `[../../../../../../components/AgencyCivilCasesPage.astro:const otherJobPageRows = otherJobRows.slice(pageStart, pageStart + PAGE_SIZE);]` `[../../../../../../lib/data/agency-civil-case-rows.ts:) => Math.max(1, ...rowCounts.map((count) => Math.ceil(count / pageSize)));]`
- When the own list ends on an earlier page than the other-jobs list, its section shows `No more cases in this list.`; the other-jobs section keeps its heading and count on every page. `[../../../../../../components/AgencyCivilCasesPage.astro:No more cases in this list.]` `[../../../../../../components/AgencyStaffOtherJobCases.astro:{rows.length ? (]`
- The own list and the count in the page description (`N civil cases tied to this agency's personnel records.`) are the agency's own cases (`data.civilCases`). Cases from staff members' other jobs appear only in their own section with their own count, `otherJobRows.length`; the two counts are never summed. `[index.astro:rows={buildAgencyCivilCaseRows(data)}]` `[../../../../../../components/AgencyCivilCasesPage.astro:civil cases tied to this agency's personnel records.]` `[../../../../../../components/AgencyCivilCasesPage.astro:count={otherJobRows.length}]`
- `AgencyCivilCasesPage` throws `<agencyPath>civil-cases/ has no page <n>; it has <last> page(s).` when the page number is not a whole number from 1 to the last page. `[../../../../../../components/AgencyCivilCasesPage.astro:civil-cases/ has no page ${currentPage}; it has ${lastPage} page(s).]`
- The page contains no `throw` of its own. `[index.astro:loadAgencyDetailByRouteParams(]`

## Side Effects

- Build-time data loading only, through `loadAgencyLocationStaticPathsForTopic` and `loadAgencyDetailByRouteParams`. No writes, network calls or client script in this file. `[index.astro:#src/lib/data/agency-detail.js]`

## Verification

- Run: `npm run build`
