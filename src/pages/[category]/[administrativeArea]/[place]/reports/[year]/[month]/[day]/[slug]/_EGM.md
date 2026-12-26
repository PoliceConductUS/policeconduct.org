# Report detail page

## Overview

Static Astro page for the route `/[category]/[administrativeArea]/[place]/reports/[year]/[month]/[day]/[slug]/`. It reloads one report by its route path, checks required fields, builds schema.org structured data, and renders the report facts, narrative, people involved, related cases and evidence links inside `PageShell`.

## Interface

- Route `/[category]/[administrativeArea]/[place]/reports/[year]/[month]/[day]/[slug]/`; route params: `category`, `administrativeArea`, `place`, `year`, `month`, `day`, `slug`. No props. `[index.astro:const { administrativeArea, category, day, month, place, slug, year } =]`
- `getStaticPaths()` emits one path per entry of `loadReportPageRoutes()` (`#src/lib/data/build-payloads.js`): the reports whose `report` `page_path` row is published. The route params are that entry's segment columns. `[index.astro:loadReportPageRoutes]`
- The route path is built from all seven params and the report is reloaded with `loadReportDetail(routePath)` (`#src/lib/report-detail.js`). `[index.astro:const data = await loadReportDetail(routePath);]`
- `pagePath` is `data.canonicalPath`; it is passed to `PageShell` as both `pagePath` and `canonicalUrl`. `[index.astro:const pagePath = data.canonicalPath;]`
- `PageShell` (`#src/layouts/PageShell.astro`) props: `title` (report title plus ` | PoliceConduct.org`), `description` (`metaDescription`), `pagePath`, `canonicalUrl`, `structuredData`, `breadcrumbs`, `eyebrow="Public report"`, `heading` (report title). `[index.astro:eyebrow="Public report"]`
- `PageShell` prop `searchLocationPathIds` holds one id: the `locationPathId` of the report's summary row, loaded by the exact route path with `loadReportSummaryByPath(routePath)` (`#src/lib/data/build-payloads.js`). A report page with no summary row throws. `[index.astro:const { locationPathId } = await loadReportSummaryByPath(routePath);]` `[index.astro:searchLocationPathIds={[locationPathId]}]`
- Breadcrumbs: Home, then the seven `data.breadcrumbs` entries (state, area, place, Reports, year, month, day), then the report title. `loadReportDetail` sets an entry's `href` only when that page's `page_path` row (page_type `location`, `topic` or `report_archive`) is published; an entry with a null `href` renders as text. `[index.astro:...data.breadcrumbs.map]` ``[../../../../../../../../../lib/report-detail.ts:href: published.has(`${pageType} ${path}`) ? path : null,]``
- `PrefillBootstrap` renders in the default slot. `[index.astro:<PrefillBootstrap />]`
- Header slot: an `EntityActionBar` holding one `PrefillNavButton` to `/about/contact/` with payload `{ whoami: "Subscriber", message }`, where the message names `pagePath`. `[index.astro:Please notify me when this report changes:]`
- Fact list: Incident date (with ` at <time>` when a time is present) always renders. The page shows no single report agency, because the database records none; each linked person's agency appears under "People involved". Location, Submitted by, Experience type, Setting, Complaint filed, Case number, Bodycam requested, Charges and Updated render only when their value is present. `[index.astro:<dt>Bodycam requested</dt>]`
- `ReportNarrative` (`#src/components/ReportNarrative.astro`) receives `facts={data.facts}` and `description`: the report description when it is a non-empty string, else `null`, so a missing description renders no narrative. `[index.astro:description={reportDescriptionSource || null}]`
- `ReportPeople` (`#src/components/ReportPeople.astro`) renders "People involved" and "Related cases". Each person is a link to `personnelPath` and each agency a link to `agencyPath` when that path is set, and text otherwise. The section always renders, because `loadReportDetail` throws when the report has no `review_personnel` rows. `[index.astro:<ReportPeople]`
- "Related cases" lists each entry of `data.relatedCases` as a link when `path` is set and as text otherwise; omitted when empty. `[index.astro:relatedCases={data.relatedCases}]`
- "Records and evidence" renders one link per evidence link. A link with a truthy `getVideoEmbedUrl(link.url)` points to `<canonicalPath>watch/<link.id>/`; any other link points to `link.url` with `target="_blank"` and `rel="noopener noreferrer"`. The section is omitted when there are no evidence links. `[index.astro:{evidenceLinks.length ? (]`
- `ReportDisclaimer` and `RecordDataNotes` (with `recordPath={pagePath}`) render at the end of the page. `[index.astro:<RecordDataNotes recordPath={pagePath} />]`
- Structured data is one `@graph` with `buildWebSite`, `buildContentPageNode` (id `<pageUrl>#webpage`), `buildPublisherOrganization`, one `GovernmentOrganization` node per linked agency, one `Person` node per linked officer, and a `Report` node (id `<pageUrl>#report`). Helpers come from `#src/lib/structured-data.js`. `[index.astro:"@type": "Report",]`
- Subdirectory: [watch](./watch/_EGM.md) - watch page for one video evidence link of the report.

## Invariants

- Throws `Report <path> has no published page_path row.` when `loadReportDetail` returns nothing. `[index.astro:has no published page_path row.]`
- The watch page builds the report path from the seven report params and checks the request path against `data.canonicalPath` plus `watch/<videoId>/`. `[watch/[videoId].astro:if (Astro.url.pathname !== watchPath)]`
- Throws when `data.report.title` is not a non-blank string. `[index.astro:is missing required title.]`
- Incident time: a value that starts with `H:MM` or `HH:MM` (later characters are ignored) is shown as a 12-hour time with AM or PM; a missing value, a value that does not match, an hour above 23 or minutes above 59 render nothing. `[index.astro:if (hour24 > 23 || minutes > 59) {]`
- The incident date is formatted with `formatIncidentDate` from `src/lib/format.js`: `en-US`, short month, in UTC (owner, 2026-12-22). `[index.astro:const incidentDateDisplay = formatIncidentDate(data.report.incident_date);]`
- The meta description is the report description with HTML tags stripped and whitespace collapsed. A text of 160 characters or fewer is used unchanged. A longer text is cut to at most 160 characters and ended with an ellipsis; the cut moves back to the last space only when that space is after position 40, and trailing punctuation is removed before the ellipsis; the full text stays on the `Report` node. `[index.astro:const truncateForMeta = (text: string, max = 160) => {]`
- When `data.report.description` is not a string or is an empty string, the description falls back to a fixed sentence that includes the report title. `[index.astro:Public record of a reported police experience:]`
- The `Report` node author is always a `Person` named `Anonymous`, and the publisher is `organizationId(siteUrl)`. `[index.astro:name: "Anonymous",]`
- Officer nodes are built only for entries with a `personnelPath`; agency nodes only for entries with an `agencyPath`. Both lists are de-duplicated by `@id`. `[index.astro:if (!entry.personnelPath) {]`
- `datePublished`, `dateModified`, `contentLocation` and `about` are added to the `Report` node only when their source value exists. `[index.astro:...(createdAtIso ? { datePublished: createdAtIso } : {}),]`

## Side Effects

- Imports the global stylesheet `#src/styles/civic-ledger.css`. `[index.astro:import "#src/styles/civic-ledger.css";]`
- Build-time data loading only, through `loadReportPageRoutes()` and `loadReportDetail()`. No writes or network calls in this file; client behaviour is limited to what `PrefillBootstrap` and `PrefillNavButton` provide. `[index.astro:<PrefillBootstrap />]`

## Verification

- Run: `npm run test:e2e`
