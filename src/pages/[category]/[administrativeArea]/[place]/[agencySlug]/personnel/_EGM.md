# Agency personnel topic page

## Overview

Static Astro page for the route `/[category]/[administrativeArea]/[place]/[agencySlug]/personnel/`. It wraps the shared `AgencyTopicPage` component and lists the agency's personnel with `AgencyPersonnelList`.

## Interface

- Route `/[category]/[administrativeArea]/[place]/[agencySlug]/personnel/`; route params: `category`, `administrativeArea`, `place`, `agencySlug`. No props are read. `[index.astro:Astro.params]`
- `getStaticPaths()` returns `loadAgencyLocationStaticPathsForTopic("personnel")` from `#src/lib/data/agency-detail.js` unchanged. It yields an agency only when the agency's `page_path` row of page_type `topic` for `personnel/` is published. `[index.astro:return loadAgencyLocationStaticPathsForTopic("personnel");]` `[../../../../../../lib/data/agency-detail.ts:own page_path row (page_type 'topic') is published.]`
- The agency is reloaded on every render with `loadAgencyDetailByRouteParams(Astro.params)`; `employees` and `counts` are taken from the result. `employees` holds one entry per person, with that person's assignment rows at this agency in `assignments`. `[index.astro:const { employees, counts } = data;]` `[../../../../../../lib/data/agency-detail.ts:// One roster entry per person; the person's assignment rows at this agency]`
- `AgencyTopicPage` props: `data`, `topicLabel="Personnel"`, `topicSlug="personnel"`, and a fixed `description`. `[index.astro:description="Personnel linked to this agency."]`
- Slot content: `AgencyPersonnelList` (`#src/components/AgencyPersonnelList.astro`) with `employees={employees}` and `counts={counts}` (the `counts` object `loadAgencyDetail` returns; its personnel counts come from `site_agency_page`). `[index.astro:<AgencyPersonnelList employees={employees} counts={counts} />]`
- No pagination in this file: the whole `employees` list is passed to `AgencyPersonnelList`. `[index.astro:<AgencyPersonnelList employees={employees} counts={counts} />]`

## Invariants

- Route identity comes only from `Astro.params`. `[index.astro:loadAgencyDetailByRouteParams(Astro.params)]`
- The page contains no `throw` of its own. `[index.astro:loadAgencyDetailByRouteParams(]`

## Side Effects

- Build-time data loading only, through `loadAgencyLocationStaticPathsForTopic` and `loadAgencyDetailByRouteParams`. No writes, network calls or client script in this file. `[index.astro:#src/lib/data/agency-detail.js]`

## Verification

- Run: `npm run test:e2e`
