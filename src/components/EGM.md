# components

## Overview

Shared Astro components for PoliceConduct.org pages, plus one TypeScript type
module. Components receive already-loaded data through props; a small number
load data themselves at build time (listed under Side Effects). Several
components ship a client `<script>` that enhances server-rendered markup in the
browser. Whole-page components (`*Page.astro`) wrap their output in
`#src/layouts/PageShell.astro`, directly or through another whole-page
component: `AgencyCivilCasesPage` and `AgencyReportsPage` through
`AgencyTopicPage`, and `CivicScopedIndexPage` through
`CivicScopedOverviewPage`. `[AgencyReportsPage.astro:<AgencyTopicPage]`
`[CivicScopedIndexPage.astro:CivicScopedOverviewPage]`

Citations use the form `[file:text]`, where `text` appears verbatim in that file
of this directory.

## Interface

### Type module

- `MetricCardAction`: discriminated union on `kind` (`"link"` or `"button"`),
  each with `href` and `label`. `[metric-card-types.ts:export type MetricCardAction]`
- `MetricCardItem`: `{ accent?, action?, detail?, icon?, label, value }`, with
  `accent` and `icon` typed from `#src/lib/metric-vocabulary.js`.
  `[metric-card-types.ts:export type MetricCardItem]`

### Whole-page components

- `AgencyCivilCasesPage`: props `currentPage`, `data` (the `AgencyTopicPage`
  data), `rows: CivilCaseRow[]` and `otherJobRows: StaffOtherJobCaseRow[]`;
  page N shows page N of each list, `PAGE_SIZE` (50) rows per list, and the
  last page is `lastAgencyCivilCasesPage` of the two list lengths, so it
  follows the longer list. `[AgencyCivilCasesPage.astro:otherJobRows: StaffOtherJobCaseRow[];]`
  `[AgencyCivilCasesPage.astro:const lastPage = lastAgencyCivilCasesPage(]`
  `[AgencyCivilCasesPage.astro:otherJobRows.slice(pageStart, pageStart + PAGE_SIZE)]`
- `AgencyReportsPage`: props `currentPage`, `data` (the `AgencyTopicPage` data
  plus `reportedReports`), `lastPage`, `pageReports`; each report needs `title`
  and has an optional `url` that can be `null`.
  `[AgencyReportsPage.astro:url?: string | null;]`
- `AgencyTopicPage`: props optional `currentPage` (default 1), `data`
  (`agencyName`, `agencyPath`, `administrativeArea`, `administrativeAreaPath`,
  `categoryLabel`, `categoryPath`, `placeLabel`, `placePath`), `description`,
  `topicLabel`, `topicSlug`; renders a default slot. `administrativeAreaPath`,
  `categoryPath` and `placePath` are optional; they are undefined when that
  location page is not published.
  `[AgencyTopicPage.astro:Location page paths are undefined when the page is not published.]`
  The page path is
  `${data.agencyPath}${topicSlug}/` on page 1 and adds `page/${currentPage}/`
  after it; the structured data uses that path.
  `[AgencyTopicPage.astro:topicSlug]`
  ``[AgencyTopicPage.astro:currentPage > 1 ? `${topicPath}page/${currentPage}/` : topicPath;]``
- `CivicAgencyHierarchyPage`: props `model: FederalAgencyIndexModel` and
  `site: URL | undefined`; renders a default slot.
  `[CivicAgencyHierarchyPage.astro:FederalAgencyIndexModel]`
- `CivicChildIndexPage`: props `currentPage`, `label`,
  `model: CivicIndexModel`, `pagePath`; shows `PAGE_SIZE` rows of
  `model.rows` per page and groups that page's rows by first letter.
  `[CivicChildIndexPage.astro:alphaGroups]`
  `[CivicChildIndexPage.astro:model.rows.slice(]`
- `CivicIndexPage`: props `model: CivicIndexModel` and `site: URL | undefined`;
  renders a default slot and builds prefill payloads for the add-agency,
  add-civil-case and get-updates actions.
  `[CivicIndexPage.astro:addAgencyPrefill]`
- `CivicScopedIndexPage`: props `model: CivicIndexModel` and
  `kind: CivicTopicKind`; composes `CivicScopedOverviewPage` with
  `CivicScopedRowsTable`. `[CivicScopedIndexPage.astro:CivicTopicKind]`
- `CivicScopedOverviewPage`: props `model`, `kind`, optional
  `records: CivicTopicRecords`; `kind` selects one of `budget`, `civil-cases`,
  `fatal-force-incidents`, `liability-costs`, `outcomes-by-income`; renders a
  default slot. `[CivicScopedOverviewPage.astro:pageConfig]`
- `ReportArchivePage`: props `breadcrumbs`, `pagePath`,
  `reports: ReportSummary[]`, `title`; derives the location label by removing
  the `Reports for ` prefix from `title`.
  `[ReportArchivePage.astro:locationLabel]`
- `WatchPage`: props `video: VideoLink`, `videos: VideoLink[]`, `parentTitle`,
  `parentPath`, `watchPath`; emits `VideoObject` structured data and
  previous/next links from the position of `video` in `videos`.
  `[WatchPage.astro:VideoObject]`

### Navigation and layout components

- `Breadcrumb`: props `items` (`label`, optional `href`, optional `current`)
  and optional `className`; emits `BreadcrumbList` JSON-LD.
  `[Breadcrumb.astro:BreadcrumbItem]`
- `DataPanel`: props optional `id`, `title`, optional `description`, optional
  `className`; default slot. `[DataPanel.astro:className]`
- `EntityActionBar`: props optional `primary`, `actions`, `more` (each item
  `{ label, href }`); default slot between the prop-driven actions and the
  "More actions" menu. `[EntityActionBar.astro:ActionItem]`
- `MastheadSearch`: no props; a `role="search"` form that submits `q` by GET to
  `/find-records/`. After the input it renders the State control
  (`[data-site-search-state]`): a visible `<label>` "State" and a native
  `<select name="state">` whose only built option is "All states" (empty
  value). The control is rendered `hidden`, and the component stylesheet keeps
  it `display: none` while hidden; `src/lib/client/site.js` fills and shows
  it. The results panel is positioned against the form, so it opens below the
  input and the State control: one row on desktop, a column below 768px.
  `[MastheadSearch.astro:data-site-search-input]`
  `[MastheadSearch.astro:<div class="masthead-search-state" data-site-search-state hidden>]`
  `[MastheadSearch.astro:<option value="">All states</option>]`
  `[MastheadSearch.astro:.masthead-search-state[hidden] {]`
- `PageHeader`: props `title`, optional `eyebrow`, optional `description`;
  default slot and a named `actions` slot. `[PageHeader.astro:hasActions]`
- `Pagination`: props `basePath`, `currentPage`, `lastPage`; shows a window of
  page numbers from `currentPage - 2` to `currentPage + 2`.
  `[Pagination.astro:windowStart]`
- `TableScroll`: no props; default slot wrapping a wide table.
  `[TableScroll.astro:Purely structural: no props]`

### Metric and statistic components

- `MetricCard`: prop `metric: MetricCardItem`; maps `accent` to a role and
  treats `--`, `$--` and the empty string as empty values.
  `[MetricCard.astro:roleByAccent]`
- `MetricCardButton`: prop `href`; default slot.
  `[MetricCardButton.astro:href]`
- `MetricCardLink`: prop `href`; default slot. `[MetricCardLink.astro:href]`
- `MetricGrid`: props `metrics: MetricCardItem[]` and optional `columns`
  (`"auto"`, `"four"`, `"five"`; default `"auto"`).
  `[MetricGrid.astro:columns = "auto"]`
- `SampleMeasurementChart`: props `ariaLabel`, `rows` (`label`, `value`,
  optional `width`, optional `segments`), optional `legend`.
  `[SampleMeasurementChart.astro:ChartRow]`
- `StatCell`: exports type `StatCellRole`; props are a union of `MetricProps`
  (`label`, optional `variant` `"strip"` or `"topic"`, `value`, `meta`, `gloss`,
  `href`, `actionLabel`, `empty`, `currency`, `role`, `helpCollectHref`,
  `helpCollectLabel`) and `DrillProps` (`drill: true`, `childCount`,
  `childLabel`, `jumpOptions`, `placeholder`, `selectLabel`, `browse`
  (`{ href, label }` or `null`), optional `id`).
  `[StatCell.astro:type Props = MetricProps | DrillProps]`
  `[StatCell.astro:browse: { href: string; label: string } | null;]`
- `StatStrip`: props `ariaLabel`, optional `drillFirst` (default `false`),
  optional `columns` (`"four-plus-jump"`, `"three-plus-jump"`, `"five"`,
  `"four"`); default slot. `[StatStrip.astro:drillFirst = false]`

### Agency, personnel and record components

- `AgencyPersonnelList`: props `employees` (one item per person, each with
  nested `assignments` (`title`, `start_date`, `end_date`, optional `license`
  with `licenseType` and `status`), optional `officer`
  (`first_name`, `last_name`, `path`), optional `reportCount`, and required
  `adverseActionCount`) and `counts` (`personnel`, `currentPersonnel`,
  `formerPersonnel`, `uncertainPersonnel`); renders the whole agency roster
  grouped by first letter. `[AgencyPersonnelList.astro:assignments: AssignmentLike[];]`
  `[AgencyPersonnelList.astro:type StaffCounts]`
- `ArrestBeatMap`: props `data: BeatMap`, `agencyName`, `firstMonth`,
  `lastMonth`, `caption` and optional `source` (the agency scope's stored
  `site_arrest_coverage.source_namespace`, passed by the agency page only), and
  the named slot `heading`. It takes no `scope` and no count. The months are
  shown with `formatMonth`. `[ArrestBeatMap.astro:caption: string;]`
  `[ArrestBeatMap.astro:source?: string;]`
  `[ArrestBeatMap.astro:<slot name="heading" />]`
  `[ArrestBeatMap.astro:formatMonth(firstMonth)]`
- `ArrestBeatMap` lists each beat's stored name and its count; the count list
  has no total line. `[ArrestBeatMap.astro:<strong>{beat.name}</strong>]`
- `LicenseTimeline`: props `entries: LicenseTimelineEntry[]` and optional
  `initialCount` (default 8). `[LicenseTimeline.astro:initialCount = 8]`
- `LicenseActionDetails`: props `action` and `details: LicenseActionDetails`.
  `[LicenseActionDetails.astro:details: LicenseActionDetails;]`
- `LicensingAuthorityExplanations`: prop `explanations:
AuthorityExplanation[]`. `[LicensingAuthorityExplanations.astro:explanations]`
- `LicensingAuthorityExplanations` renders one section per explanation with
  `id` `explanation.anchor`: the heading as an H2, the rendered body, and a
  "Laws" list linking each citation to its `url`.
  `[LicensingAuthorityExplanations.astro:set:html={explanation.bodyHtml}]`
- `RecordLabels`: prop `labels: RecordLabel[]`; renders nothing when empty,
  else one list item per label with class `record-label--<tone>`, the text
  linked to `label.href` when it is set.
  `[RecordLabels.astro:record-label--${label.tone}]`
- `LicensingAuthorityRecords`: props are the fields of `AuthorityRecords`:
  `licenses`, `actions`, `actionDetails`.
  `[LicensingAuthorityRecords.astro:AuthorityRecords]`
- `PersonnelArrestProfiles`: prop `profiles: ArrestProfile[]`; named
  slot `introduction`; renders one table per present entry of `dimensions`.
  `[PersonnelArrestProfiles.astro:profiles: ArrestProfile[];]`
  `[PersonnelArrestProfiles.astro:slot name="introduction"]`
- `PersonnelArrestProfiles` opens "These are recorded arrests where this
  officer was the arresting officer. They do not measure safety or misconduct."
  For each assignment it shows the stored arrest total, "Recorded months: "
  with the stored first and last month as month and year (`formatMonth`),
  "Source: " with the stored `coverage.source`
  (`site_arrest_coverage.source_namespace`) and no date, the stored charge-row
  and distinct-charge-record totals, and "Source wording is kept as recorded."
  `[PersonnelArrestProfiles.astro:<p>Source: {profile.coverage.source}</p>]`
  `[PersonnelArrestProfiles.astro:formatMonth(profile.coverage.firstMonth)]`
- `PersonnelArrestProfiles` tables and the record key each reads (the loader
  fills each from `site_arrest_breakdown`): Year `by_year`, Month `by_month`,
  Week (ISO calendar) `by_iso_week`, Day of week `by_day_of_week`, Hour as
  recorded `by_hour`, the three by charge level (`arrests_by_level`,
  `charge_rows_by_level`, `distinct_charge_records_by_level`) and the three by
  offense (`arrests_by_offense`, `charge_rows_by_offense`,
  `distinct_charge_records_by_offense`), whose row labels are the stored charge
  text. A Month row's label is its stored bucket shown as month and year; rows
  stay in the order of the stored bucket. There is no district table.
  `[PersonnelArrestProfiles.astro:const labelFor = (key: string, bucket: string) =>]`
- `PersonnelArrestProfiles` income table, when the record's `incomeRows` is
  not empty: `<details open>` (always open) with the summary "Estimated
  household income ({N} groups)", then `<div class="table-responsive">`
  holding `<table class="table">` with the caption "Estimated household
  income" and no `data-breakdown` attribute. Columns: "Estimated household
  income" (the stored `household_income_band.label`), "Count" (the row's stored
  `arrest_count`) and "Percentage" (`arrest_count` divided by the scope's
  `site_arrest_coverage.arrest_count`, one decimal place, "%" with no space
  before it). Every row comes from `site_arrest_breakdown` and
  `household_income_band`, in the order the loader gives. The table has no
  Total row and no row for arrests with no income band (owner, 2026-12-26:
  "missing data is skipped and an annotation is added"; 2026-12-27: "No Total
  row"; "Percent of all arrests").
  `[PersonnelArrestProfiles.astro:<caption>Estimated household income</caption>]`
  `[PersonnelArrestProfiles.astro:const incomePercentage]`
- The income-table note is a `<p>` inside the same `<details>`, after the
  table: "Income here is the typical (median) household income of the
  neighborhood where the arrested person lived, based on the home address in
  the arrest record. It is not the person's own income. It does not show where
  the arrest happened." It is in the page only when the table is. The removed
  sentence "Residential tracts describe home neighborhoods, not arrest
  locations or personal income." described a table that is no longer shown.
  `[PersonnelArrestProfiles.astro:<p>{incomeNote}</p>]`
- After the income table's `<details>`, `PersonnelArrestProfiles` shows "No
  neighborhood income is recorded for {count} of this officer's arrests." when
  the stored `coverage.arrestsWithoutIncomeBand` is above zero. An assignment
  with no income rows has no income table and shows the sentence alone (owner,
  2026-12-28: "Show the sentence alone").
  `[PersonnelArrestProfiles.astro:profile.coverage.arrestsWithoutIncomeBand > 0 && (]`
- Order inside each assignment's `<article>` in `PersonnelArrestProfiles`: the
  count tables, then the income table with its note and its sentence, then the
  beat map (`ArrestBeatMap`
  with an `<h4>` in the slot `heading`, the caption "Arrests where this officer
  was the arresting officer" and no `source`) when the record has a `beatMap`,
  then "No police beat is recorded for {count} of this officer's arrests." when
  the stored `coverage.arrestsWithoutBeat` is above zero. An assignment with no
  map shows the sentence alone, last (owner, 2026-12-28: "Tables, income, then
  map"; "Show the sentence alone").
  `[PersonnelArrestProfiles.astro:<h4 slot="heading">Arrests by police beat</h4>]`
  `[PersonnelArrestProfiles.astro:profile.coverage.arrestsWithoutBeat > 0 && (]`
- `PersonnelArrestProfiles` links each profile's agency name to
  `profile.agency.href` when it is set and shows the name as text otherwise.
  `[PersonnelArrestProfiles.astro:profile.agency.href ? (]`
- `PersonnelAssignments`: props `assignmentHistory` (each with `id`, optional
  `title`, `license_id`, `start_date`, `end_date`, `labels: RecordLabel[]`,
  and an `agency` with `id`,
  `name` and `page_path`), `annotations` (the active `AgencyPersonnel`
  annotation rows, loaded by the page) and `licensing: PersonnelLicensing`.
  `[PersonnelAssignments.astro:assignmentHistory]`
- `PersonnelAssignments` leaves the Role cell empty when an assignment has no
  `title`; it shows no derived employment status.
  `[PersonnelAssignments.astro:<td>{entry.title}</td>]`
- `PersonnelDeceasedNotice`: props `message` (the stored `deceased_message`,
  or `null`) and optional `source`; it renders the message only when present
  and never generates one. `[PersonnelDeceasedNotice.astro:message: string | null]`
- `PersonnelLicenseCards`: prop `licenses: License[]`; renders one card per
  license with the id `license-{id}`. "Issued by" links to
  `license.authority.href` when it is set and is plain text otherwise.
  `[PersonnelLicenseCards.astro:license.authority.href ? (]`
- `PersonnelLicenseCards` holds the card styles in its own `<style>` block.
  The license status pill is neutral: text `--ipc-color-ink-soft`, border
  `--ipc-color-rule-strong`, background `--ipc-color-paper-raised`. A license
  with no stored status has no pill.
  `[PersonnelLicenseCards.astro:.personnel-license-card .personnel-status-pill {]`
  `[PersonnelLicenseCards.astro:{license.status ? (]`
- `PersonnelEducation`: prop `records: EducationRecord[]`.
  `[PersonnelEducation.astro:EducationRecord]`
- `PersonnelTopicPage`: props `slug`, `topic`, `currentPage`; the page of a
  person's reports, civil cases or training.
  `[PersonnelTopicPage.astro:currentPage: number;]`
- `UsaChoroplethMap`: props `stats` (`code`, `count`, optional `href`,
  `hoverLabel`), optional `title`, `subtitle`, `emptyLabel`,
  `interactionLabel`, `federalPanel`, `headerAction`.
  `[UsaChoroplethMap.astro:FederalPanel]`

### Report, civil case and data-note components

- `AgencyStaffOtherJobCases`: props `count` (the length of the whole list)
  and `rows: StaffOtherJobCaseRow[]` (this page's slice, empty when the list
  ended on an earlier page). `[AgencyStaffOtherJobCases.astro:rows: StaffOtherJobCaseRow[];]`
- `AiComplaintSummary`: prop `summary: AiComplaintSummary`.
  `[AiComplaintSummary.astro:summary: AiComplaintSummary]`
- `CivicScopedRowsTable`: prop `records: CivicTopicRecords`; renders a table
  only when `records.kind` is `civil-cases` and `records.rows` is not empty,
  headed by `records.totalCount` cases. The Filed column formats the date in
  UTC, so a date-only value shows its own calendar day.
  `[CivicScopedRowsTable.astro:timeZone: "UTC"]`
  `[CivicScopedRowsTable.astro:renderTable && !empty]`
  `[CivicScopedRowsTable.astro:records.totalCount.toLocaleString("en-US")]`
- `ComplaintSummaryUnavailable`: prop
  `unavailability: ComplaintSummaryUnavailability` (required); the message depends
  on `reason` (`missing_copy`, `available_unsummarized`, or anything else).
  `[ComplaintSummaryUnavailable.astro:available_unsummarized]`
- `CivilCaseParties`: props `officers: CivilCaseDetailOfficer[]` and
  `agencies: CivilCaseDetailAgency[]`; each person or agency is a link when its
  `path` is set and text otherwise.
  `[CivilCaseParties.astro:officer.path ?]`
- `CoverageLinks`: prop `links: CoverageLink[]`.
  `[CoverageLinks.astro:CoverageLink]`
- `DataAnnotationIndex`: props `base`, `view` (one element of the
  `annotationPages` result), `filters` (the `annotationFilters` result).
  `[DataAnnotationIndex.astro:view.filterParts]`
- `DataAnnotations`: props `annotations: unknown` and optional `field`; labels
  entries of type `warning`, `error` and `correction` as "Warning", "Data
  error" and "Correction"; any other type is labeled "Correction".
  `[DataAnnotations.astro:parseAnnotations]`
  `[../lib/data/annotation-values.js:export function annotationNoteLabel(entry)]`
- `RecordDataNotes`: prop `recordPath`; shows the data annotations whose
  `record_url` equals `recordPath`. `[RecordDataNotes.astro:recordPath]`
- `ReportDisclaimer`: no props; fixed text linking to
  `/legal-notice/terms-of-service`.
  `[ReportDisclaimer.astro:/legal-notice/terms-of-service]`
- `ReportNarrative`: props `description: string | null` and
  `facts: ReportDetailFacts`; reads `whatHappened`, `feelings`,
  `desiredOutcome`, `whatElse` and `purpose`.
  `[ReportNarrative.astro:ReportDetailFacts]`
- `ReportPeople`: props `officers` and `relatedCases` from
  `ReportDetailModel`; each person, agency and related case is a link when its
  path is set and text otherwise.
  `[ReportPeople.astro:entry.personnelPath ?]`

### Action, analytics and prefill components

- `AnalyticsConsent`: no props; renders a hidden `<dialog>` with analytics and
  advertising checkboxes, three buttons, and a hidden Global Privacy Control
  note (`[data-gpc-note]`).
  `[AnalyticsConsent.astro:data-analytics-consent]`
- `GoogleAnalytics`: no props; script only.
  `[GoogleAnalytics.astro:initializeAnalytics]`
- `HelpCollectDataButton`: props `context`, `sourcePage`, optional `topic`;
  builds a message and passes it to `PrefillNavButton`.
  `[HelpCollectDataButton.astro:sourcePage]`
- `PrefillBootstrap`: no props; loads `/prefill-bootstrap.js`.
  `[PrefillBootstrap.astro:/prefill-bootstrap.js]`
- `PrefillNavButton`: props `payload` (object or string), `to`, optional
  `variant` (`"button"` or `"link"`), plus any `<button>` attribute; default
  slot. `[PrefillNavButton.astro:data-prefill-payload]`

### Composition, slots and rendered output

- `AgencyCivilCasesPage` wraps `AgencyTopicPage` with `topicSlug="civil-cases"`
  and renders two sections. The first, "Cases tied to this agency's personnel
  records", renders only when `rows` is not empty and shows columns Case,
  Cause number, Court, Filed (formatted in UTC) and Outcome inside
  `TableScroll`. `[AgencyCivilCasesPage.astro:topicSlug="civil-cases"]`
  `[AgencyCivilCasesPage.astro:Cases tied to this agency's personnel records]`
  `[AgencyCivilCasesPage.astro:timeZone: "UTC"]`
- The second section is `AgencyStaffOtherJobCases`, rendered only when
  `otherJobRows` is not empty, with `count` set to the length of
  `otherJobRows` and `rows` set to this page's slice.
  `[AgencyCivilCasesPage.astro:count={otherJobRows.length}]`
- `AgencyCivilCasesPage` renders one `Pagination` for both sections when the
  last page is above 1. `[AgencyCivilCasesPage.astro:{lastPage > 1 ? (]`
- In each section, a case title links to `caseUrl` when it is set and is text
  otherwise; when a list has rows but none on the current page, the section
  shows "No more cases in this list."
  `[AgencyCivilCasesPage.astro:row.caseUrl ? (]`
  `[AgencyCivilCasesPage.astro:No more cases in this list.]`
  `[AgencyStaffOtherJobCases.astro:No more cases in this list.]`
- `AgencyCivilCasesPage` describes the page with the total count of `rows` as
  civil cases tied to the agency's personnel records; the count excludes
  `otherJobRows`.
  `[AgencyCivilCasesPage.astro:civil cases tied to this agency's personnel records.]`
- `AgencyStaffOtherJobCases` renders the section "Cases from staff members'
  other jobs", a line stating these cases are tied to a staff member's job at
  another agency, not to this agency, and `count` as "N case" or "N cases".
  `[AgencyStaffOtherJobCases.astro:Cases from staff members' other jobs]`
  `[AgencyStaffOtherJobCases.astro:count === 1 ? "" : "s"]`
- `AgencyStaffOtherJobCases` renders columns Case, Cause number, Court, Filed
  (`formatShortDate`), Outcome and Staff members inside `TableScroll`; each
  staff entry shows the person's name, " — while at ", and the case agencies
  separated by commas; a person or agency name links when its `href` is set
  and is text otherwise.
  `[AgencyStaffOtherJobCases.astro:<th scope="col">Staff members</th>]`
  `[AgencyStaffOtherJobCases.astro:{" — while at "}]`
  `[AgencyStaffOtherJobCases.astro:agency.href ? (]`
- `AgencyReportsPage` wraps `AgencyTopicPage` with `topicSlug="reports"`, lists
  `pageReports` with a `formatIncidentDate` (UTC day) incident date when the report has
  one, and adds `Pagination`
  when `lastPage > 1`. `[AgencyReportsPage.astro:topicSlug="reports"]`
- `AgencyTopicPage` passes a six-item breadcrumb trail (Home, category,
  administrative area, place, agency, topic) to `PageShell`; the category,
  administrative-area and place items take their `href` from `categoryPath`,
  `administrativeAreaPath` and `placePath`, so an item has no link when its
  path is undefined, and the agency name is shown as stored.
  `[AgencyTopicPage.astro:{ label: data.categoryLabel, href: data.categoryPath },]`
  `[AgencyTopicPage.astro:{ label: data.placeLabel, href: data.placePath },]`
- `CivicAgencyHierarchyPage` composes `HelpCollectDataButton` and a filter
  input in the `actions` slot, `MetricGrid` (five columns),
  `DataPanel` with `SampleMeasurementChart`, and a row
  table; with `model.isFieldOfficesTable` it uses `TableScroll` and renders no
  section when `model.rows` is empty; otherwise it adds a `View` column.
  `[CivicAgencyHierarchyPage.astro:model.isFieldOfficesTable]`
- `CivicChildIndexPage` sets the canonical URL to
  `${pagePath}page/${page.currentPage}/` for pages after the first and adds
  `Pagination` when `page.lastPage > 1`.
  `[CivicChildIndexPage.astro:canonicalPath]`
- `CivicChildIndexPage` and `AgencyCivilCasesPage` throw when `currentPage` is
  not a whole number from 1 to the last page.
  `[CivicChildIndexPage.astro:has no page]`
  `[AgencyCivilCasesPage.astro:has no page]`
- `CivicIndexPage` renders a `StatStrip` led by a drill `StatCell` built from
  `model.jumpCell`, one `StatCell` per `model.statCells`, a topic row from
  `model.pendingTopics`, an `aside` slot with a link to `/report/new/` and
  three `PrefillNavButton` buttons (`/agency/new/`, `/civil-cases/new/`,
  `/about/contact/`), and a "Licensing authority" link in the `actions` slot
  when a state authority link exists. `[CivicIndexPage.astro:model.pendingTopics]`
- `CivicScopedOverviewPage` renders its slot only when `records` has rows;
  otherwise it renders one empty topic `StatCell` with a help-collect link from
  `buildHelpCollectHref`. `[CivicScopedOverviewPage.astro:hasRows]`
- `CivicScopedRowsTable` renders columns Case, Court, Filed and Agencies
  inside `TableScroll`; a case title or agency name links when its `href` is
  set and is text otherwise.
  `[CivicScopedRowsTable.astro:<th scope="col">Agencies</th>]`
  `[CivicScopedRowsTable.astro:{agency.href ? (]`
- `ReportArchivePage` puts `HelpCollectDataButton` in the `actions` slot,
  renders `MetricGrid` with four columns, two sample charts, and one link per
  report with its `incidentDate` and optional `address`.
  `[ReportArchivePage.astro:report-archive-list]`
- `WatchPage` fills the `header` slot of `PageShell` with a link to the parent
  record and embeds the video in an `iframe` whose `src` is
  `getVideoEmbedUrl(video.url)`; previous/next links use
  `${parentPath}watch/${id}/`. `[WatchPage.astro:slot="header"]`
- `AgencyTopicPage` and `ReportArchivePage` pass `buildCollectionPage`
  structured data to `PageShell` (`ReportArchivePage` lists one item per
  report), and `CivicIndexPage` and `CivicAgencyHierarchyPage` pass
  `buildWebPage` structured data with `type: "CollectionPage"`.
  `[AgencyTopicPage.astro:buildCollectionPage]`
  `[ReportArchivePage.astro:items: reports.map]`
  `[CivicIndexPage.astro:type: "CollectionPage"]`
  `[CivicAgencyHierarchyPage.astro:type: "CollectionPage"]`
- `MetricCard` renders `MetricCardLink` when `action.kind` is `link` and
  `MetricCardButton` otherwise; both render an `<a>`.
  `[MetricCard.astro:action.kind === "link"]`
- `MetricGrid` renders one `MetricCard` per metric. `[MetricGrid.astro:<MetricCard metric={metric} />]`
- `HelpCollectDataButton` renders a `PrefillNavButton` to `/volunteer/` with a
  payload of `interest`, `skills`, `source_page`, `context` and `topic`.
  `[HelpCollectDataButton.astro:source_page: sourcePage]`
- `EntityActionBar` always renders a "More actions" `<details>` menu holding
  "Copy link" (`data-copy-link`, with a `data-copy-link-status` live region)
  and a link to `/data-and-methods/`, followed by any `more` items.
  `[EntityActionBar.astro:data-copy-link-status]`
- `StatCell` drill shape renders a GET `<form data-jump-form>` whose action is
  `browse.href` (no action when `browse` is `null`), rendered when `browse` is
  not `null` or `jumpOptions` is not empty (with neither, no form and no
  select), a `<select data-jump-select>` of `jumpOptions`, a
  `data-jump-status` live region, and a browse link only when `browse` is not
  `null`; the select id defaults to `civic-jump`.
  `[StatCell.astro:data-jump-form]`
  `[StatCell.astro:action={props.browse?.href}]`
  `[StatCell.astro:{props.browse || props.jumpOptions.length > 0 ? (]`
- `AiComplaintSummary` splits `summary.summary` into paragraphs on blank lines
  and links to `summary.source.sourcePage`.
  `[AiComplaintSummary.astro:summary.source.sourcePage]`
- `ComplaintSummaryUnavailable` links to `unavailability.sourceUrl` only for
  `available_unsummarized`, links to `/help-center/court-documents/` only for
  `missing_copy` (before the donation sentence), and always links to
  `/donate/`.
  `[ComplaintSummaryUnavailable.astro:unavailability.sourceUrl]`
- `CoverageLinks` renders a `data-page-part="news"` section with one list item
  per link (title, `source_name`, `published_at`, `summary`, `notes`, officers)
  carrying `data-source-namespace` and `data-source-id`, plus a
  `<template data-template="coverage-item">`.
  `[CoverageLinks.astro:data-template="coverage-item"]`
- `DataAnnotationIndex` renders type and source filter links, a count, a CSV
  download link to `${annotationHref(base, view.filterParts)}data.csv`, a table
  of `view.rows` (Record, Field and value, Note, Source), and page links when
  `view.pageCount > 1`. `[DataAnnotationIndex.astro:Download all matching notes (CSV)]`
- `DataAnnotations` renders one list item per entry with the entry's label
  and the `message` from `annotationDisplay`; it shows no value, source or
  evidence. `[DataAnnotations.astro:{annotationDisplay(entry).message}]`
- `RecordDataNotes` passes `field`, `value`, `type`, `message`,
  `source_namespace`, `source_record_id` (plus `replacement_value` for
  corrections and `evidence` when defined) to `DataAnnotations`.
  `[RecordDataNotes.astro:source_record_id]`
- `ReportNarrative` renders `description` as HTML with `set:html` under a
  "What happened" heading, and omits both when `description` is null; it
  renders each remaining fact as plain text.
  `[ReportNarrative.astro:set:html={description}]`
- `LicenseTimeline` shows the first `initialCount` entries and puts the rest in
  a `<details>`; an entry with no `actionDate` shows no date. Every entry is
  styled the same; the site does not classify actions. Each entry shows its
  stored labels with `RecordLabels` under the action. An entry whose `details`
  is set also renders `LicenseActionDetails`.
  `[LicenseTimeline.astro:Show all {entries.length} license events]`
  `[LicenseTimeline.astro:{entry.details ? (]`
  `[LicenseTimeline.astro:formatShortDate(entry.actionDate) : null]`
- `LicensingAuthorityRecords` renders a section nav plus up to three sections:
  a licenses table (type, status, count), a license actions table (action,
  count, latest date) and a "License action details" section of cards (action,
  license types, date, case number, allegation, and a "Details" block) whose
  person's name links to `record.personnelPath` and is plain text when it is
  `null`. `[LicensingAuthorityRecords.astro:record.personnelPath]`
  `[LicensingAuthorityRecords.astro:<h2 id="action-detail-heading">License action details</h2>]`
- `LicenseActionDetails` renders a "Details" `<details>` block with the
  license action's case number, end date, allegation, rule violation, finding, chief's
  action and penalty, each only when present, and a "Source document" link
  when `details.documentUrl` is set.
  `[LicenseActionDetails.astro:Details]`
  `[LicenseActionDetails.astro:{details.documentUrl && (]`
- `PersonnelEducation` renders one card per record (name, completion date,
  credits, sponsor, instructor), in the order given.
  `[PersonnelEducation.astro:data-education-id={record.id}]`
- `PersonnelAssignments` renders columns Agency, Role, License, Start Date and
  End Date; a null date shows an empty cell; the Start Date cell shows the
  assignment's labels with `RecordLabels`; `DataAnnotations` is
  rendered for the `start_date` and `end_date` fields.
  `[PersonnelAssignments.astro:field="end_date"]`
- `PersonnelArrestProfiles` renders one `<article data-arrest-profile-id>` per
  profile, and the attribute holds the scope's `agency_personnel_id`; the year, month, ISO week and day-of-week tables always render, and
  the other dimensions render only when the breakdown key exists.
  `[PersonnelArrestProfiles.astro:Object.hasOwn(profile.breakdowns, key)]`
- `UsaChoroplethMap` renders one SVG path per entry of `USA_STATE_PATHS`,
  seven small-state pills (MA, CT, RI, NJ, DE, MD, DC), an optional header
  action (a `PrefillNavButton` when `prefillPayload` is set), an optional
  federal panel, and a help-collect link to `/volunteer/?source=<path>`.
  `[UsaChoroplethMap.astro:SMALL_STATE_CHIPS]`

## Invariants

- `Pagination` renders nothing when `lastPage` is 1 or less;
  `DataAnnotations` and `RecordDataNotes` render nothing when there are no
  entries; `LicenseTimeline` renders nothing when `entries` is empty.
  `[Pagination.astro:lastPage > 1]`
  `[DataAnnotations.astro:entries.length > 0]`
  `[RecordDataNotes.astro:recordAnnotations.length > 0]`
- `CoverageLinks` keeps its section in the page but sets `hidden` when there
  are no links. `[CoverageLinks.astro:hidden={!links.length}]`
- `StatCell` treats a cell as empty when `empty` is set, or when `value` is
  null or the empty string; an empty cell is never a link and shows the
  help-collect link only when `helpCollectHref` is given.
  `[StatCell.astro:props.empty ?? (value == null || value === "")]`
- `DataAnnotationIndex` does not link the record label when the entry field is
  `excluded_records`. `[DataAnnotationIndex.astro:excluded_records]`
- `AgencyPersonnelList` shows, on each assignment's context line, the type
  and status of that assignment's `license` as stored, after the title and
  dates, and nothing for an assignment with no license.
  `[AgencyPersonnelList.astro:assignment.license?.licenseType,]`
- `AgencyPersonnelList` renders a name without a link when the officer has no
  `path`; names and titles are shown as stored.
  `[AgencyPersonnelList.astro:roster-name--inert]`
- `CivicAgencyHierarchyPage` renders no chart panel on an
  `/outcomes-by-income/` page and the `model.charts` panels elsewhere;
  `MetricGrid` renders only when `model.metrics` is not empty.
  `[CivicAgencyHierarchyPage.astro:isOutcomesByIncomePage]`
- `CivicAgencyHierarchyPage` shows a row's label as text, with no link and no
  View link, when the row's `href` is `null`.
  `[CivicAgencyHierarchyPage.astro:row.href ? (]`
- `AgencyReportsPage` shows a report's title as text, with no link, when its
  `url` is missing or `null`. `[AgencyReportsPage.astro:report.url ?? null]`
  `[AgencyReportsPage.astro:recent-list-text]`
- `Pagination` throws when `basePath` does not end with `/`.
  `[Pagination.astro:Pagination basePath must end with '/']`
- `Pagination` links page 1 to `basePath` itself and later pages to
  `${basePath}page/${n}/`. `[Pagination.astro:page/${pageNumber}/]`
- `PersonnelArrestProfiles` renders nothing when `profiles` is empty.
  `[PersonnelArrestProfiles.astro:profiles.length > 0]`
- `PersonnelAssignments` throws when an assignment's `license_id` is not in
  `licensing.licenses`. `[PersonnelAssignments.astro:references missing license]`
- `PersonnelAssignments` links an agency name only when
  `entry.agency.page_path` is not null, and uses that path as the link.
  `[PersonnelAssignments.astro:entry.agency.page_path ? (]`
- `AgencyPersonnelList` shows one meta line per assignment with its stored
  title and its stored start and end years, with no per-row status label; the
  report count is on the first line.
  `[AgencyPersonnelList.astro:index === 0 ? reports : null]` Its summary line shows the
  `counts` prop as given: the total and the current, former and (when above
  zero) uncertain counts of distinct people, which come from the intake view
  `site_agency_count` through `loadAgencyDetail`. It computes no count. It sorts rows
  by surname with a first-name fallback using `civicIndexCollator`.
  `[AgencyPersonnelList.astro:const tenure =]`
  `[AgencyPersonnelList.astro:counts.uncertainPersonnel ?]`
  `[AgencyPersonnelList.astro:civicIndexCollator.compare(a.sortKey, b.sortKey)]`
- `AgencyPersonnelList` always renders the "With adverse actions" checkbox;
  it filters on `adverseActionCount`. A row links to `officer.path`.
  `[AgencyPersonnelList.astro:data-adverse-action-count={row.adverseActionCount}]`
  `[AgencyPersonnelList.astro:href: employee.officer?.path || null,]`
- `AgencyPersonnelList` shows the search and jump tools only when the
  roster has 15 or more rows. `[AgencyPersonnelList.astro:showTools = total >= 15]`
- `Breadcrumb` adds a `Home` item when the trail does not start with it, marks
  the last item current when none is flagged, and emits JSON-LD only when the
  trail has at least two items and every non-current item has an `href`.
  `[Breadcrumb.astro:hasValidTrail]`
- `Breadcrumb` escapes `<` in the serialized JSON-LD.
  `[Breadcrumb.astro:serializedBreadcrumbData]`
- `CivicScopedRowsTable` shows at most the first 50 civil case rows.
  `[CivicScopedRowsTable.astro:records.rows.slice(0, 50)]`
- `ReportArchivePage` reads `reports[0]!.year`, so `reports` must not be
  empty. `[ReportArchivePage.astro:reports[0]!.year]`
- `ReportNarrative` omits the "What happened" section when its visible text
  equals the visible text of `description`.
  `[ReportNarrative.astro:existingText !== visibleText(text)]`
- `SampleMeasurementChart` accepts `width` and `segments` but does not render
  them. `[SampleMeasurementChart.astro:intentionally not rendered]`
- `StatCell` never renders a numeric zero for an unavailable metric; it shows
  `--`, or `$--` when `currency` is set.
  `[StatCell.astro:an unavailable metric never renders a]`
- `ArrestBeatMap` renders the map box and the drag text only when `data.beats`
  is not empty. They sit in a `hidden` wrapper that the script shows, so neither
  is visible without JavaScript. `[ArrestBeatMap.astro:data.beats.length > 0]`
  `[ArrestBeatMap.astro:<div class="arrest-beat-view" hidden>]`
- `ArrestBeatMap` shows "Source: {source}." only when the page passes a
  `source`. `[ArrestBeatMap.astro:{source &&]`
- `UsaChoroplethMap` fills states on a log scale of `count`, and a state is
  interactive only when its stat has an `href`.
  `[UsaChoroplethMap.astro:isInteractive]`
- `PrefillNavButton` uses the pathname of `to` as the storage key.
  `[PrefillNavButton.astro:storageKey]`
- `CivicIndexPage` loads a state authority link only when `model.level` is
  `state`. `[CivicIndexPage.astro:loadStateAuthorityLink]`
- `CoverageLinks` marks the publisher, date, summary, notes and officers of each
  item with the same `data-news-*` hooks as its template. Intake's daily news job
  reads them from the page. `[CoverageLinks.astro:data-news-officers]`
- `CoverageLinks` puts the id of the linked `agency_personnel` row on each officer.
  `[CoverageLinks.astro:data-agency-assignment-id={person.assignmentId}]`
- `CoverageLinks` renders an officer name as `a` when the officer has a
  published personnel `path`, and as `span` otherwise.
  `[CoverageLinks.astro:person.path ? (]`
- `MastheadSearch`, `AnalyticsConsent`, `Breadcrumb` and `EntityActionBar`
  mark their markup `data-pagefind-ignore` so it stays out of the search index.
  `[MastheadSearch.astro:data-pagefind-ignore]`
  `[AnalyticsConsent.astro:data-pagefind-ignore]`
  `[Breadcrumb.astro:<nav aria-label="Breadcrumb" data-pagefind-ignore>]`
  `[EntityActionBar.astro:<div class="entity-actions" data-pagefind-ignore>]`
- `PersonnelAssignments` always renders its section heading and renders the
  assignment table only when `assignmentHistory` is not empty.
  `[PersonnelAssignments.astro:{assignmentHistory.length ? (]`

## Side Effects

- `RecordDataNotes` calls `loadDataAnnotations()` at build time.
  `[RecordDataNotes.astro:loadDataAnnotations]`
- `CivicScopedIndexPage` calls `loadCivicTopicRecords(model, kind)` at build
  time. `[CivicScopedIndexPage.astro:loadCivicTopicRecords]`
- `CivicIndexPage` calls `loadStateAuthorityLink(model.pagePath)` at build
  time. `[CivicIndexPage.astro:loadStateAuthorityLink]`
- `PrefillNavButton` binds one delegated document click handler per page
  (guarded by `__ipcPrefillBound`), sends `prefill_link_click` (and
  `map_header_action_clicked` for header actions) to
  `window.__IPC_ANALYTICS__`, writes the payload to `sessionStorage`, then
  navigates with `window.location.assign`.
  `[PrefillNavButton.astro:window.sessionStorage.setItem]`
- `PrefillBootstrap` loads the external script `/prefill-bootstrap.js`.
  `[PrefillBootstrap.astro:is:inline]`
- `AnalyticsConsent` runs `initializeConsentControls()` from
  `../lib/client/analytics-consent.js` in the browser.
  `[AnalyticsConsent.astro:initializeConsentControls]`
- `GoogleAnalytics` runs `initializeAnalytics()` from
  `../lib/client/analytics.js` in the browser.
  `[GoogleAnalytics.astro:initializeAnalytics]`
- `ArrestBeatMap` creates a Leaflet map in the browser from the `data-beats`
  attribute and repositions labels on `zoomend moveend resize`; it adds no tile
  layer. It removes `hidden` from the wrapper before it creates the map.
  `[ArrestBeatMap.astro:arrangeLabels]`
  `[ArrestBeatMap.astro:.hidden = false]`
- When no free spot is found, a label stays on its anchor and may overlap.
  `[ArrestBeatMap.astro:if (point) {]`
- `AgencyPersonnelList` filters roster items in the browser by name and
  adverse action checkbox, and rewrites the summary text.
  `[AgencyPersonnelList.astro:data-roster-input]`
- `LicensingAuthorityRecords` filters and pages license action details in the
  browser, 10 per page. `[LicensingAuthorityRecords.astro:data-action-detail-browser]`
- `CivicAgencyHierarchyPage` hides hierarchy items that do not match the
  filter input in the browser.
  `[CivicAgencyHierarchyPage.astro:data-civic-hierarchy-filter-input]`
- `UsaChoroplethMap` toggles the `is-linked-active` class on matching state
  nodes on pointer and focus events. `[UsaChoroplethMap.astro:is-linked-active]`
- `ArrestBeatMap` imports `leaflet/dist/leaflet.css`;
  `AgencyPersonnelList`, `AgencyTopicPage`, `CivicAgencyHierarchyPage`,
  `CivicChildIndexPage`, `CivicIndexPage`, `CivicScopedOverviewPage`,
  `EntityActionBar`, `PageHeader` and `WatchPage` import
  `#src/styles/civic-ledger.css`.
  `[ArrestBeatMap.astro:leaflet/dist/leaflet.css]`
  `[PageHeader.astro:#src/styles/civic-ledger.css]`

## Verification

- Run: `npm run test:client` (`scripts/ai-complaint-render.test.mjs` renders
  `AiComplaintSummary` and `ComplaintSummaryUnavailable`;
  `scripts/public-claims.test.mjs` renders `AgencyReportsPage` and
  `ReportDisclaimer`).
- Run: `npm run test:e2e` (specs under `tests/e2e/` exercise the rendered
  components in the browser).
- Run: `npm test` for the full chain.

## Search state filter values

- `CivicIndexPage`, `CivicScopedOverviewPage` (and `CivicScopedIndexPage`
  through it) and `CivicChildIndexPage` pass `model.locationPathId` to
  `PageShell` as `searchLocationPathIds`, or an empty list when the model has
  none (the federal index). `[CivicIndexPage.astro:model.locationPathId === undefined ? [] : [model.locationPathId]]`
  `[CivicScopedOverviewPage.astro:model.locationPathId === undefined ? [] : [model.locationPathId]]`
  `[CivicChildIndexPage.astro:model.locationPathId === undefined ? [] : [model.locationPathId]]`
- `AgencyTopicPage` requires `data.locationPathId` (the agency's own
  `location_path_id`) and passes it; `AgencyCivilCasesPage` and
  `AgencyReportsPage` pass their `data` through unchanged.
  `[AgencyTopicPage.astro:searchLocationPathIds={[data.locationPathId]}]`
- `ReportArchivePage` requires the prop `locationPathId` (the archive's own
  scope location) and passes it.
  `[ReportArchivePage.astro:searchLocationPathIds={[locationPathId]}]`
- `WatchPage` requires the prop `searchLocationPathIds` (its parent record's
  ids) and passes it through.
  `[WatchPage.astro:searchLocationPathIds={searchLocationPathIds}]`
- `CivicAgencyHierarchyPage` and `PersonnelTopicPage` pass none: a federal
  agency has no state, and personnel pages are not searchable.
