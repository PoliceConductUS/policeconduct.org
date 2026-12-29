# Personnel profile page (`src/pages/personnel/[slug]`)

## Overview

Astro dynamic page for the routes `/personnel/{slug}/`. It shows one person's profile: the headline agency assignment and status, metric cards, agencies (assignment history), civil cases, licenses, license history, arrest records and coverage links, in that order (courses are only on the training sub-page, owner, 2026-12-22), plus buttons that carry prefill data to the site's forms. The page has no form of its own, no pagination and no client script of its own. The subdirectories hold the per-person topic pages.

## Interface

- Route `/personnel/{slug}/`: the profile path is the loaded row's `page_path`, the path of its published `page_path` row; the page throws when it is missing. `[index.astro:const officerPath: string = data.page.page_path;]` `[index.astro:has no page_path.]`
- `getStaticPaths` calls `loadPersonnelStaticPaths` in `src/lib/data/personnel.ts`, which reads `public.page_path` rows with page type `personnel`, entity kind `Personnel` and status `published` and takes the slug from the stored path; it throws on a malformed path. `[index.astro:return loadPersonnelStaticPaths();]`
- Each emitted path has the single param `slug` and no props. `[../../../lib/data/personnel.ts:return { params: { slug: parts[1] } };]`
- The only route param is `slug`. `[index.astro:const { slug } = Astro.params;]`
- The render calls `loadPersonnelPage(slug)`, which reloads the person by the exact path `/personnel/{slug}/` from `public.site_personnel_page`, joined to a `public.page_path` row of page type `personnel` that is `published`, then reads `public.personnel` by the row's `personnel_id`. `[index.astro:const data = await loadPersonnelPage(slug);]`
- The render loads the person's `public.agency_personnel` rows through the intake view `public.site_assignment` (filtered by `personnel_path`), each with its `employment_status`. `[../../../lib/data/personnel.ts:from public.site_assignment sa]`
- The headline assignment (`headline_agency_personnel_id`, `headline_agency_id`, badge number, employment status, end date as `YYYY-MM-DD` and `headline_basis`) comes from the same `public.site_personnel_page` row. The page names the person's agency only from it and selects no assignment itself. `[../../../lib/data/personnel.ts:pp.headline_basis]`
- The render loads the assigned agencies from `public.agency`, each with `page_path`: the path of its `public.page_path` row of page type `agency`, entity kind `Agency` and status `published`, or null. `[../../../lib/data/personnel.ts:page.path as page_path]`
- The render loads the person's reports from `public.site_report_personnel` (one row per report), each with `path`: the path of its `public.page_path` row of page type `report` that is `published`, or null. `[../../../lib/data/personnel.ts:from public.site_report_personnel srp]`
- The render loads the person's civil cases from `public.site_civil_case_scope` (scope level `personnel`), each with `path` from its `published` `public.page_path` row of page type `civil_case`, or null. `[../../../lib/data/personnel.ts:and scope.scope_level = 'personnel']`
- The render loads the person's topic paths from `public.site_topic_page` rows with scope kind `personnel` and the person's path as `scope_path`, joined to the topic's own `public.page_path` row of page type `topic`, entity kind `Personnel` and status `published`; each topic maps to that stored path and its `record_count` (`topics`). `[../../../lib/data/personnel.ts:const topics = new Map<]`
- The render loads the active `public.data_annotation` rows whose subject is one of the person's `AgencyPersonnel` rows, ordered by id. `[../../../lib/data/personnel.ts:subject_kind = 'AgencyPersonnel']`
- Civil cases are ordered by filed date (newest first), title, then cause number. `[../../../lib/data/personnel.ts:order by scope.filed_date desc, scope.title asc, scope.cause_number asc]`
- Coverage links come from `loadCoverageLinksForOfficer` in `src/lib/data/coverage.js`. `[index.astro:const coverageLinks = await loadCoverageLinksForOfficer(data.officer.id);]`
- Arrest profiles come from `loadArrestProfilesForPersonnel` in `src/lib/data/arrest-profiles.js`. `[index.astro:const arrestProfiles = await loadArrestProfilesForPersonnel(data.officer.id);]`
- Licensing data comes from `loadLicensingForPersonnel` in `src/lib/data/licensing.js`. `[index.astro:const licensing = await loadLicensingForPersonnel(data.officer.id);]`
- The Training metric card, built like the Reports card (owner, 2026-12-22), shows the `training` topic's `site_topic_page.record_count` and links "View details" to that topic's path; with no `training` topic row the card is left off (owner, 2026-12-22). `[index.astro:const trainingTopic = data.topics.get("training");]`
- The page shows no courses (owner, 2026-12-22). It reads one course with `loadEducationForPersonnel` (`src/lib/data/personnel-education.js`) and passes it to `requireTrainingPage` (`src/lib/personnel-training.js`), which throws when the person has courses but no published training page. `[index.astro:requireTrainingPage(]`
- Agencies are indexed by id with `mapBy` from `src/lib/data.js`. `[index.astro:const agenciesById = mapBy(data.agencies, "id");]`
- Assignment history is produced by `normalizeAgencyHistory` from `src/lib/data.js`. `[index.astro:const history = normalizeAgencyHistory(data.agencyOfficers);]`
- The displayed name joins prefix, first name, middle name, last name and suffix, skipping empty parts. `[index.astro:data.officer.prefix,]`
- Each civil case title links to its published path and renders as text when the path is null. `[index.astro:caseUrl: caseItem.path,]`
- Each report carries its published path, or null. `[index.astro:const reportItems = data.reports;]`
- The person is treated as deceased when `deceased_on` has a value. `[index.astro:const isDeceased = Boolean(deceasedOnValue);]`
- The deceased message is the stored `deceased_message`, or `null`; the page never generates one. `[index.astro:const deceasedPublicMessage =]`
- The headline agency is the `agency_id` of the headline row, looked up among the loaded agencies. `[index.astro:const currentAgency = agenciesById[headline.agency_id];]`
- `headlineWording` maps `headline_basis` to the assignment label and status label: `Current` to "Current agency", "Active"; `Most recent` to "Most recent agency", "Former"; `Recorded` to "Recorded agency", "Status uncertain". `[index.astro:const headlineWording = {]`
- The headline end date is the headline row's `end_date`, formatted with `formatAssignmentDate` from `src/lib/data/assignment-status.js`, only when the row's `employment_status` is `Former`. `[index.astro:headline.employment_status === "Former" && headline.end_date]`
- The agency name used in prefill payloads is the headline agency name upper-cased for `en-US`. `[index.astro:const currentAgencyPrefillName = currentAgency.name.toLocaleUpperCase("en-US");]`
- The page title is `page_title` of the person's `public.site_personnel_page` row. `[index.astro:const pageTitle: string = data.page.page_title;]`
- The page description is `page_description` of the same row. `[index.astro:const pageDescription: string = data.page.page_description;]`
- The past employer summary lists the assignments whose `employment_status` is `Former` as agency name, date range and badge number. `[index.astro:.filter((entry) => entry.employment_status === "Former")]`
- The civil litigation summary lists each case as title, cause number, court and case path, skipping empty parts; a case with no published path has no link part. `[index.astro:caseItem.title!,]`
- The report links summary is the published report paths joined by newlines; reports with no published path are left out. `[index.astro:const reportLinksSummary = reportItems]`
- The `/report/new/` prefill payload is JSON with `officer.department` (upper-cased headline agency name) and `officer.name`, typed as `ReportNewPrefill` from `src/lib/forms/prefill`. `[index.astro:} satisfies ReportNewPrefill);]`
- The `/civil-cases/new/` prefill payload is JSON with `jurisdiction` (lower-cased headline agency state), `defendants` (the name and the upper-cased agency name), `summary` (the name, profile path, assignment label and agency) and `links` (the profile path plus up to three report links). `[index.astro:jurisdiction: String(currentAgency.state || "").toLowerCase(),]`
- The `/personnel/new/` prefill payload is JSON with `firstName`, `lastName`, `suffix`, `badgeNumber`, `currentAgency`, `currentAgencyCity`, `currentAgencyState`, `pastEmployers`, `civilLitigation` and `reportLinks`. `[index.astro:const pastEmployerPrefillPayload = JSON.stringify({]`
- In that payload the three current agency fields are empty strings unless `headline_basis` is `Current`. `[index.astro:currentAgency: hasCurrentAssignment ? currentAgencyPrefillName : "",]`
- The `/personnel/suggest-edit/` prefill payload is JSON with `officerPath`, `officerName`, `badgeNumber`, `currentEmployer` (empty unless `Current`), `pastEmployers` and `civilLitigation`. `[index.astro:currentEmployer: hasCurrentAssignment ? currentAgencyPrefillName : "",]`
- The claim profile prefill payload for `/about/contact/` is JSON with `whoami: "Profile Owner"` and a message that names the profile path. `[index.astro:whoami: "Profile Owner",]`
- The portrait comes from `getPersonnelPhotoById` in `src/lib/personnel-photos.js`; when it returns nothing the image is `/img/personnel/default.webp`. `[index.astro:const personnelImageSrc = personnelPhoto || "/img/personnel/default.webp";]`
- The status label is "Deceased" for a deceased person, otherwise the `headlineWording` status label. `[index.astro:const statusLabel = isDeceased ? "Deceased" : wording.status;]`
- The agencies metric card shows the count of distinct agencies in the assignment history and links to `#agency-assignments`. `[index.astro:href: "#agency-assignments",]`
- The current salary metric card always shows `--`. `[index.astro:label: metricVisuals.currentSalary.label,]`
- The civil cases metric card shows "active / total" from `open_civil_case_count` and `civil_case_count` of the person's `public.site_personnel_page` row, with the detail `metricLabels.activeTotal`. ``[index.astro:value: `${formatCount(activeCivilCaseCount)} / ${formatCount(civilCaseCount)}`,]``
- The civil cases metric card links to the stored path of the person's `civil-cases` topic page, and has no link when that topic has no published path. `[index.astro:const civilCasesTopicPath = data.topics.get("civil-cases")?.path;]`
- The liability costs metric card always shows `--`. `[index.astro:label: metricVisuals.liabilityCosts.label,]`
- The arrests metric card shows the person's one arrest scope's `coverage.totalArrests` (`site_arrest_coverage.arrest_count`), with the detail "Recorded arrests", and links to `#arrest-records`; with no arrest profile it shows `--`. `[index.astro:formatCount(arrestProfile.coverage.totalArrests)]` `[index.astro:detail: "Recorded arrests",]`
- More than one arrest profile for a person stops the build, because the card shows one profile's count. `[index.astro:the Arrests card shows one profile's count]`
- The reports metric card shows `report_count` of the person's `public.site_personnel_page` row and links to the stored path of the person's `reports` topic page, and has no link when that topic has no published path. `[index.astro:const reportsTopicPath = data.topics.get("reports")?.path;]`
- Metric labels, icons and accents come from `metricVisuals` and `metricLabels` in `src/lib/metric-vocabulary.js`; the card type is `MetricCardItem` from `src/components/metric-card-types.js`. `[index.astro:const personnelMetricCards: MetricCardItem[] = []`
- Counts are formatted with `Intl.NumberFormat("en-US")`. `[index.astro:new Intl.NumberFormat("en-US").format(value);]`
- Structured data is a schema.org `@graph` built with `buildWebSite`, `buildContentPageNode`, `buildPublisherOrganization`, `buildGovernmentOrganizationNode` and `buildPersonNode` from `src/lib/structured-data.js`. `[index.astro:buildWebSite(siteUrl),]`
- The government organization node is built only when the headline agency has a published `page_path`. `[index.astro:currentAgency.page_path]`
- The person node gets `worksForId` only when the organization node exists and `headline_basis` is `Current`. `[index.astro:organization && hasCurrentAssignment ? organization["@id"] : undefined,]`
- The content page node has the type `ProfilePage`, the id page URL plus `#profilepage`, and `dateModified` from the person's `updated_at`. `[index.astro:dateModified: String(data.officer.updated_at),]`
- The person node gets `image` only when a mapped photo exists. `[index.astro:image: hasPersonnelPhoto]`
- The person node gets `deathDate` only for a deceased person. `[index.astro:deathDate: isDeceased ? String(deceasedOnValue) : undefined,]`
- `PageShell` (`src/layouts/PageShell.astro`) receives `title`, `description`, `pagePath`, `canonicalUrl`, `structuredData`, `searchable` and `breadcrumbs`. `[index.astro:canonicalUrl={officerPath}]`
- `PageShell` prop `searchable` is `false`. `[index.astro:searchable={false}]`
- `PageShell` prop `breadcrumbs` is Home, Personnel (`/personnel/`), then the person's name. `[index.astro:{ label: officerName, href: officerPath },]`
- Renders `PrefillBootstrap` (`src/components/PrefillBootstrap.astro`). `[index.astro:<PrefillBootstrap />]`
- The `hero` slot holds the page `h1` with the person's name. `[index.astro:<h1 class="ipc-page-title">{officerName}</h1>]`
- The hero line shows the assignment label and the headline agency name; the name is a link to the agency's published path only when `page_path` is not null, and text otherwise. `[index.astro:<a href={currentAgencyPath}>{currentAgency.name}</a>]`
- The hero line shows the agency city and state. `[index.astro:{currentAgencyLocation}]`
- The hero line shows "assignment ended" plus the date for a non-current headline with an end date. `[index.astro:assignment ended {headlineEndDateDisplay}]`
- The hero shows the fixed note "Combined career data aggregated across all known agencies." `[index.astro:Combined career data aggregated across all known agencies.]`
- For a deceased person the hero renders `PersonnelDeceasedNotice` (`src/components/PersonnelDeceasedNotice.astro`) with the props `message` and `source` (`deceased_source`). `[index.astro:source={data.officer.deceased_source}]`
- The hero `EntityActionBar` (`src/components/EntityActionBar.astro`) holds `HelpCollectDataButton` (`src/components/HelpCollectDataButton.astro`) with `context` (name), `sourcePage` (profile path) and `topic="Personnel"`. `[index.astro:topic="Personnel"]`
- The hero action bar holds a `PrefillNavButton` (`src/components/PrefillNavButton.astro`) "Suggest edit" to `/personnel/suggest-edit/` with the suggest-edit payload. `[index.astro:payload={suggestEditPrefillPayload}]`
- The hero action bar holds a `PrefillNavButton` "Share an experience" to `/report/new/` with the report payload. `[index.astro:payload={reportNewPrefillPayload}]`
- The portrait image has the alt text "Portrait of" plus the name. ``[index.astro:<img src={personnelImageSrc} alt={`Portrait of ${officerName}`} />]``
- The hero aside always shows "Status" with the status label, in the green pill of the page's `:global(.personnel-status-pill)` rule. The license card pill shares the class and is neutral; `PersonnelLicenseCards.astro` styles it. `[index.astro:<span class="personnel-status-pill">{statusLabel}</span>]` `[index.astro::global(.personnel-status-pill) {]`
- The hero aside shows "Badge Number" only when the headline row has a badge number. `[index.astro:<dt>Badge Number</dt>]`
- The hero aside always shows the assignment label with the agency name, linked to the agency's published path only when `page_path` is not null. `[index.astro:<dt>{assignmentStatusLabel}</dt>]`
- The hero aside shows "Assignment ended" only for a non-current headline with an end date. `[index.astro:<dt>Assignment ended</dt>]`
- The hero aside always shows "Updated" with `updated_at` formatted by `formatShortDate` from `src/lib/format.js`. `[index.astro:<dd>{formatShortDate(data.officer.updated_at)}</dd>]`
- Renders `MetricGrid` (`src/components/MetricGrid.astro`) with the prop `metrics`. `[index.astro:<MetricGrid metrics={personnelMetricCards} />]`
- Renders `PersonnelArrestProfiles` (`src/components/PersonnelArrestProfiles.astro`) with the prop `profiles`. `[index.astro:<PersonnelArrestProfiles profiles={arrestProfiles} />]`
- The page renders no arrest beat map itself: `PersonnelArrestProfiles` renders one for each assignment whose record has a `beatMap`. `[index.astro:<PersonnelArrestProfiles profiles={arrestProfiles} />]`
- Renders `CoverageLinks` (`src/components/CoverageLinks.astro`) with the prop `links`. `[index.astro:<CoverageLinks links={coverageLinks} />]`
- The "Licenses & certification" section renders only when `licensing.licenses` is not empty; each card has the id `license-{id}` and shows the license type.
- A license card shows "Status", "First awarded" and "Issued by" only when the matching value is present; "Issued by" links to `license.authority.href` and shows the abbreviation or the name. The `PersonnelLicenseCards` component renders the cards. `[index.astro:<PersonnelLicenseCards licenses={licensing.licenses} />]`
- The "License history" section (id `license-history`) renders only when `licensing.timeline` is not empty, using `LicenseTimeline` (`src/components/LicenseTimeline.astro`) with the prop `entries`; an entry with license action details shows them in a "Details" block. `[index.astro:<section id="license-history" class="personnel-panel">]` `[index.astro:<LicenseTimeline entries={licensing.timeline} />]`
- Sections render in this order: agency assignments, civil cases, licenses, license history, arrest profiles, coverage; courses are only on the training sub-page (owner, 2026-12-22). `[index.astro:<div class="personnel-section-grid">]`
- The "Civil Cases" section renders only when there are civil cases; its table shows at most the first four. `[index.astro:{civilCasesWithPaths.slice(0, 4).map((caseItem) => (]`
- The civil case table columns are case name (a link when the case has a published path, text otherwise), filed date, court and cause number. `[index.astro:caseItem.caseUrl ? (]`
- Renders `PersonnelAssignments` (`src/components/PersonnelAssignments.astro`) with the props `annotations`, `assignmentHistory` and `licensing`. `[index.astro:<PersonnelAssignments]`
- Each `assignmentHistory` entry carries `labels`, the stored `agency_personnel.labels` resolved with `resolveLabels` and `loadExplanationHrefs`; the build fails on a label linked to a missing explanation. `[index.astro:const explanationHrefs = await loadExplanationHrefs();]`
- The footer holds a `PrefillNavButton` "Add a civil case" to `/civil-cases/new/` with the civil case payload. `[index.astro:payload={addCivilCasePrefillPayload}]`
- The footer holds a `PrefillNavButton` "Submit past employer" to `/personnel/new/` with the past employer payload. `[index.astro:payload={pastEmployerPrefillPayload}]`
- The footer holds a `PrefillNavButton` "Notify Me" to `/about/contact/` with an object payload (`whoami: "Subscriber"` and a message naming the profile path) and `data-testid="personnel-subscribe-link"`. `[index.astro:data-testid="personnel-subscribe-link"]`
- The footer holds a `PrefillNavButton` "Claim Profile" to `/about/contact/` with the claim payload and `data-testid="personnel-claim-profile-link"`. `[index.astro:data-testid="personnel-claim-profile-link"]`
- Renders `RecordDataNotes` (`src/components/RecordDataNotes.astro`) with `recordPath` set to the profile path. `[index.astro:<RecordDataNotes recordPath={officerPath} />]`
- Imports the shared stylesheet `src/styles/civic-ledger.css`. `[index.astro:import "#src/styles/civic-ledger.css";]`
- The page `<style>` block declares the panel, table and status-pill classes as `:global()` because `PersonnelAssignments.astro` also uses them. `[index.astro::global(.personnel-panel) {]`
- [Personnel topic pages (`[topic]`)](./[topic]/_EGM.md): routes `/personnel/{slug}/reports/`, `/personnel/{slug}/civil-cases/` and `/personnel/{slug}/training/`.
- [Training pages 2 and up (`training/page`)](./training/page/_EGM.md): routes `/personnel/{slug}/training/page/{n}/`.

## Invariants

- Courses without a published `training` topic stop the build. `[../../../lib/personnel-training.js:has courses but no published training page.]`
- The render throws when the `slug` param is missing. `[index.astro:throw new Error("Personnel route requires a slug.");]`
- The render throws when no published `public.site_personnel_page` row matches the path, or when no `public.personnel` row matches the slug. `[../../../lib/data/personnel.ts:has no published site_personnel_page row]`
- The render throws when any assignment references an agency that the agency query did not return. `[index.astro:which the agency query (public.agency by id) did not return.]`
- The render throws when `headline_basis` is not one of `Current`, `Most recent` or `Recorded`. `[index.astro:has unknown headline_basis]`
- The render throws when the headline agency is missing from the loaded agencies. ``[index.astro:`Personnel ${data.officer.slug} assignment ${headline.agency_personnel_id} is missing required agency ${headline.agency_id}.`,]``
- `worksFor` is a present-tense employment claim and is emitted only when `headline_basis` is `Current`. ``[index.astro:// `worksFor` is a present-tense employment assertion, so it is emitted only]``
- The default portrait is never included in structured data. `[index.astro:const hasPersonnelPhoto = Boolean(personnelPhoto);]`
- An agency link is the path of the agency's own published `public.page_path` row; the page builds no agency path. `[../../../lib/data/personnel.ts:and page.entity_kind = 'Agency']`
- Reports and civil cases come from the intake views `public.site_report_personnel` and `public.site_civil_case_scope`, keyed by the person's path. `[../../../lib/data/personnel.ts:where srp.personnel_path = $1]`
- Route identity is carried only by the `slug` param; `getStaticPaths` passes no props. `[../../../lib/data/personnel.ts:return { params: { slug: parts[1] } };]`
- Page path and canonical URL both come from the loaded row's stored slug. `[index.astro:pagePath={officerPath}]`

## Side Effects

- `getStaticPaths` reads `public.page_path` through `withDb`. `[../../../lib/data/personnel.ts:from public.page_path page]`
- Each rendered page reads `public.site_personnel_page`, `public.site_assignment`, `public.site_report_personnel`, `public.site_civil_case_scope`, `public.site_topic_page`, `public.page_path`, `public.personnel`, `public.agency_personnel`, `public.agency` and `public.data_annotation` through `withDb`. `[../../../lib/data/personnel.ts:export const loadPersonnelPage]`
- Each rendered page calls the coverage, arrest profile, licensing and education loaders and `getPersonnelPhotoById`; any data or file access happens inside them. `[index.astro:const personnelPhoto = await getPersonnelPhotoById(data.officer.id);]`

## Verification

- Run: `npm run test:e2e`
