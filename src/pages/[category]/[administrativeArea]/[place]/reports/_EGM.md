# Place report archive pages

## Overview

Static Astro catch-all page for the route `/[category]/[administrativeArea]/[place]/reports/[...parts]/`. It renders report archive pages for the `"place"` scope with the shared `ReportArchivePage` component. Which `parts` values exist is decided entirely by `buildReportArchiveStaticPaths`.

## Interface

- Route `/[category]/[administrativeArea]/[place]/reports/[...parts]/` (file `[...parts].astro`); route params: `category`, `administrativeArea`, `place`, plus the rest param `parts`. The page body reads `Astro.url.pathname`, not `Astro.params` or `Astro.props`. `[[...parts].astro:Astro.url.pathname]`
- `getStaticPaths()` calls `buildReportArchiveStaticPaths(await loadReportArchiveRows(), await loadReportSummaries(), "place", await loadPublishedLocationPagePaths())` and returns only the `params` of each entry. `buildReportArchiveStaticPaths` comes from `#src/lib/data/report-archives.js`, `loadReportArchiveRows` and `loadPublishedLocationPagePaths` from `#src/lib/data/build-payloads.js`, and `loadReportSummaries` from `#src/lib/data/summaries.js`; the third argument is the archive scope. `[[...parts].astro:.map(({ params }) => ({ params }));]` `[[...parts].astro:await loadPublishedLocationPagePaths(),]`
- `loadReportArchiveRows` returns one row per published `reports` topic page (`site_topic_page` with a published `topic` `page_path` row) and one row per published dated archive (`site_report_archive_page` with a published `report_archive` `page_path` row). `buildReportArchiveStaticPaths` keeps the rows of this scope, so an archive page exists only where its `page_path` row is published. `[../../../../../lib/data/build-payloads.ts:and archive_path.page_type = 'report_archive']` `[../../../../../lib/data/report-archives.ts:.filter((archive) => scopeOf[archive.scopeLevel] === scope)]`
- Each archive lists the reports intake links to it in `site_report_archive_report`; the base `reports/` page lists the reports of every year archive in its scope. `[../../../../../lib/data/build-payloads.ts:from public.site_report_archive_report]`
- A breadcrumb links only when its path is in `loadPublishedLocationPagePaths()` (published `location`, `topic` and `report_archive` `page_path` rows) or is `/`; otherwise it renders as text. `[../../../../../lib/data/report-archives.ts:item.href === "/" || publishedPaths.has(item.href!)]`
- At render time the page calls `buildReportArchiveStaticPaths` again and takes the entry whose `props.pagePath` equals `Astro.url.pathname`; it reads `breadcrumbs`, `locationPathId`, `pagePath`, `reports` and `title` from that entry. `[[...parts].astro:candidate.props.pagePath === Astro.url.pathname]` `[[...parts].astro:const { breadcrumbs, locationPathId, pagePath, reports, title } = archive.props;]`
- Renders exactly one component, `ReportArchivePage` (`#src/components/ReportArchivePage.astro`), passing `breadcrumbs`, `locationPathId` (the `location_path_id` of the archive's own scope location), `pagePath`, `reports` and `title` unchanged. `[[...parts].astro:<ReportArchivePage]` `[[...parts].astro:locationPathId={locationPathId}]`
- No pagination in this file. No endpoint (`.ts`) file in this directory.
- Subdirectory: [[year]](./[year]/_EGM.md) - year, month and day segments leading to the report detail page and its watch page.

## Invariants

- The archive scope argument is the literal `"place"`. `[[...parts].astro:"place"]`
- Page identity and data never travel through `getStaticPaths()` props; the render reloads the archive rows, report summaries and published paths and finds the archive by exact path. `[[...parts].astro:candidate.props.pagePath === Astro.url.pathname]`
- The page throws when no archive has the request path. `[[...parts].astro:No report archive has the path]`
- `buildReportArchiveStaticPaths` throws when an archive lists a report path that has no report page, or lists no reports. `[../../../../../lib/data/report-archives.ts:which has no report page.]` `[../../../../../lib/data/report-archives.ts:lists no reports.]`

## Side Effects

- Build-time data loading only, through `loadReportArchiveRows()`, `loadReportSummaries()` and `loadPublishedLocationPagePaths()`. No writes, network calls or client script in this file. `[[...parts].astro:#src/lib/data/summaries.js]`

## Verification

- Run: `npm run build`
