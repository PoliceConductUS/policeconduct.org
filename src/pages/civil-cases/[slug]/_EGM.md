# Civil case detail page (`src/pages/civil-cases/[slug]`)

## Overview

Astro dynamic page for the routes `/civil-cases/{slug}/`. It shows one civil case: its facts, a complaint summary, the personnel and agencies linked to it, related links and a CourtListener notifications panel. The page has no form, no pagination and no client script of its own. The `watch` subdirectory serves the video pages linked from the related links.

## Interface

- Route `/civil-cases/{slug}/`: the case path is built from the `slug` param and the case is reloaded by that exact path. ``[index.astro:const casePath = `/civil-cases/${slug}/`;]``
- `getStaticPaths` emits one path per entry of `loadCivilCaseList()` (`src/lib/data/civil-cases.js`): the cases whose `civil_case` `page_path` row is published. `[index.astro:loadCivilCaseList]`
- `getStaticPaths` passes the single param `slug` and no props. `[index.astro:params: { slug: civilCase.slug },]`
- The only route param is `slug`. `[index.astro:const { slug } = Astro.params;]`
- The render reloads the case with `loadCivilCaseDetail(casePath)` from `src/lib/data/civil-litigation-detail.js`. `[index.astro:const data = await loadCivilCaseDetail(casePath);]`
- The loaded data is used as `civilCase`, `officers`, `agencies` and `coverageLinks`. `[index.astro:const coverageLinks = data.coverageLinks;]`
- The page description joins, when present: cause number, court, filed date, up to two officer names and up to two agency names. `[index.astro:const pageDescriptionParts = []`
- The description adds ", and others" when there are more than two officers. ``[index.astro:? `Officers: ${formatLabelList(officerNames.slice(0, 2))}${officerNames.length > 2 ? ", and others" : ""}.`]``
- The description adds ", and others" when there are more than two agencies. ``[index.astro:? `Agencies: ${formatLabelList(agencyNames.slice(0, 2))}${agencyNames.length > 2 ? ", and others" : ""}.`]``
- The description is cut to 280 characters at a word boundary and ends with "..." when cut. `[index.astro:280,]`
- Structured data is a schema.org `@graph` built with `buildWebSite`, `buildContentPageNode`, `buildPublisherOrganization`, `buildGovernmentOrganizationNode` and `buildPersonNode` from `src/lib/structured-data.js`. `[index.astro:buildWebSite(siteUrl),]`
- The content page node id is the page URL plus `#webpage`. ``[index.astro:const webpageId = `${pageUrl}#webpage`;]``
- The `LegalCase` node id is the page URL plus `#legalcase`, and it is the main entity of the content page node. ``[index.astro:const legalCaseId = `${pageUrl}#legalcase`;]``
- Each linked officer with a `path` becomes a person node with that path. `[index.astro:path: officer.path,]`
- Each linked agency with a `path` becomes a government organization node with that path. `[index.astro:path: agency.path,]`
- The `LegalCase` node gets `identifier` only when the case has a cause number. `[index.astro:? { identifier: data.civilCase.cause_number }]`
- The `LegalCase` node gets `court` only when the case has a court. `[index.astro:...(data.civilCase.court ? { court: data.civilCase.court } : {}),]`
- The `LegalCase` node gets `sameAs` only when the case has a primary source URL. `[index.astro:? { sameAs: [data.civilCase.primary_source_url] }]`
- The `LegalCase` node gets `about` references only when there is at least one linked officer or agency. `[index.astro:if (officerEntities.length || agencyEntities.length) {]`
- `PageShell` (`src/layouts/PageShell.astro`) receives `title`, `description`, `pagePath`, `canonicalUrl`, `structuredData`, `breadcrumbs`, `eyebrow` and `heading`. `[index.astro:canonicalUrl={casePagePath}]`
- `PageShell` prop `searchLocationPathIds` is `data.agencyLocationPathIds`: the `location_path_id` of every agency linked to the case through its personnel, whether or not the agency has a page. The case's own `civil_cases.location_path_id` is not used. `[index.astro:searchLocationPathIds={data.agencyLocationPathIds}]`
- `PageShell` prop `title` is the case title followed by `| PoliceConduct.org`. ``[index.astro:title={`${caseTitle} | PoliceConduct.org`}]``
- `PageShell` prop `breadcrumbs` is Home, Civil cases (`/civil-cases/`), then the case title. `[index.astro:{ label: caseTitle, href: casePagePath },]`
- `PageShell` prop `eyebrow` is "Civil case". `[index.astro:eyebrow="Civil case"]`
- The `header` slot renders `EntityActionBar` (`src/components/EntityActionBar.astro`) with one action, "Suggest edit", linking to `/civil-cases/suggest-edit/`. `[index.astro:actions={[{ label: "Suggest edit", href: "/civil-cases/suggest-edit/" }]}]`
- The fact list shows "Cause number" only when present. `[index.astro:<dt>Cause number</dt>]`
- The fact list shows "Court" only when present. `[index.astro:<dt>Court</dt>]`
- The fact list always shows "Filed" using `formatLongDate` from `src/lib/format.js`. `[index.astro:<dd>{formatLongDate(data.civilCase.filed_date)}</dd>]`
- The fact list shows "Closed" only when `date_terminated` is present. `[index.astro:<dd>{formatLongDate(data.civilCase.date_terminated)}</dd>]`
- The fact list always shows "Incident location": a link to `location_path` when the location's `location` page is published, and the name as text otherwise. `[index.astro:<dt>Incident location</dt>]`
- The fact list shows "Outcome" only when present. `[index.astro:<dd>{data.civilCase.outcome}</dd>]`
- The fact list shows a "Primary source" link labelled "Open source" only when the case has a primary source URL. `[index.astro:label: "Primary source",]`
- The primary source link opens in a new tab with `rel="noopener noreferrer"`. `[index.astro:<a href={item.href} target="_blank" rel="noopener noreferrer">]`
- Renders `AiComplaintSummary` (`src/components/AiComplaintSummary.astro`) with the prop `summary` when the case has `ai_complaint_summary`. `[index.astro:<AiComplaintSummary summary={data.civilCase.ai_complaint_summary} />]`
- Otherwise renders `ComplaintSummaryUnavailable` (`src/components/ComplaintSummaryUnavailable.astro`) with the prop `unavailability` when the case has `complaint_summary_unavailability`. `[index.astro:unavailability={data.civilCase.complaint_summary_unavailability}]`
- Renders no complaint summary section when both columns are null. `[index.astro:) : data.civilCase.complaint_summary_unavailability ? (]`
- `CivilCaseParties` (`src/components/CivilCaseParties.astro`) renders the "Personnel named in this case" and "Agencies" sections, each only when it has rows. A person or agency is a link when its `path` is set and text otherwise; the officer title and the agency city and state show when present. `[index.astro:<CivilCaseParties]`
- The "Related links" section renders only when there are coverage links. `[index.astro:<h2>Related links</h2>]`
- A coverage link that `getVideoEmbedUrl` (from `src/lib/video.js`) accepts links to the internal watch page `/civil-cases/{slug}/watch/{link.id}/`. ``[index.astro:? `${casePagePath}watch/${link.id}/`]``
- Any other coverage link goes to its own URL in a new tab with `rel="noopener noreferrer"`. `[index.astro:getVideoEmbedUrl(link.url) ? undefined : "noopener noreferrer"]`
- The aside "Case notifications" links to the CourtListener home page; the page does not pick a case URL by pattern. `[index.astro:<a href="https://www.courtlistener.com/">]`
- The aside links to the CourtListener alerts help page. `[index.astro:<a href="https://www.courtlistener.com/help/alerts/">]`
- The aside links to `/civil-cases/suggest-edit/`. `[index.astro:<a href="/civil-cases/suggest-edit/">Suggest an edit →</a>]`
- Renders `RecordDataNotes` (`src/components/RecordDataNotes.astro`) with `recordPath` set to the case path. `[index.astro:<RecordDataNotes recordPath={casePagePath} />]`
- Imports the shared stylesheet `src/styles/civic-ledger.css`. `[index.astro:import "#src/styles/civic-ledger.css";]`
- [Video watch pages (`watch`)](./watch/_EGM.md): routes `/civil-cases/{slug}/watch/{videoId}/`.

## Invariants

- The render throws when the `slug` param is missing. `[index.astro:Civil case route requires a slug.]`
- The render throws when no published case has the path, or when the loaded case's `slug` is not the `slug` param. `[index.astro:if (!data || data.civilCase.slug !== slug) {]` `[index.astro:has no published page_path row.]`
- The render throws when the loaded case has no `filed_date`. ``[index.astro:throw new Error(`Civil case ${data.civilCase.id} is missing filed_date.`);]``
- Route identity is carried only by the `slug` param; `getStaticPaths` passes no props. `[index.astro:params: { slug: civilCase.slug },]`
- Page path and canonical URL both come from the loaded case's `page_path`, the path of its published `page_path` row; the page throws when it is missing. `[index.astro:has no page_path.]` `[index.astro:pagePath={casePagePath}]`

## Side Effects

- `getStaticPaths` reads the published cases through `loadCivilCaseList()`. `[index.astro:loadCivilCaseList()]`
- Each rendered page calls `loadCivilCaseDetail()`; any data access happens inside that loader. `[index.astro:import { loadCivilCaseDetail } from "#src/lib/data/civil-litigation-detail.js";]`

## Verification

- Run: `npm run test:e2e`
