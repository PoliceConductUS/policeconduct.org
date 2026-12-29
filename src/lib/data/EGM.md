# Data Loaders (`src/lib/data`)

## Overview

Build-time data layer for the Astro site. The files here read the Postgres database through the shared `withDb` helper (defined outside this directory in `src/lib/db`), check required fields, and shape rows into the objects that pages, static-path functions and release scripts use. The directory has no subdirectories. It holds four kinds of file:

- Database loaders: `agencies.ts`, `agency-detail.ts`, `arrest-profiles.ts`, `build-payloads.ts`, `civic-topic-records.ts`, `civil-cases.ts`, `civil-litigation-detail.ts`, `coverage.ts`, `data-annotations.ts`, `federal-agencies.ts`, `licensing-authority.ts`, `licensing.ts`, `personnel-education.ts`, `personnel.ts`.
- Loaders that only reuse another loader in this directory: `civic-scoped-routes.ts`, `reports.ts`, `summaries.ts`.
- Pure functions with no input or output: `administrative-area-kind.ts`, `agency-civil-case-rows.ts`, `ai-complaint-summary.ts`, `annotation-values.js`, `annotation-views.ts`, `arrest-beats.ts`, `arrest-income.ts`, `assignment-status.js`, `civic-index.ts`, `release-news.ts`, `report-archives.ts`.
- Static data and types: `annotation-contract.json`, `personnel-topic-config.ts`, `types.ts`.

Citations have the form `[file:text]`. `file` is relative to this directory and `text` appears verbatim in that file. All SQL in this directory is `select` only. Test files (`*.test.*`) are not documented here.

## Interface

### administrative-area-kind.ts

- Type `AdministrativeAreaKind`: `Borough`, `Census Area`, `City`, `City and Borough`, `County`, `District`, `Municipio`, `Parish`. [administrative-area-kind.ts:export type AdministrativeAreaKind]
- `administrativeAreaKindFor(name)` returns the kind from the end of a `location_path.display_name` (`District` only for `District of Columbia`). [administrative-area-kind.ts:export const administrativeAreaKindFor]
- `administrativeAreaPluralFor(kind)` returns the plural label of one kind, for example `Counties` or `Cities and Boroughs`. [administrative-area-kind.ts:export const administrativeAreaPluralFor]
- `administrativeAreaPluralForState(areas)` joins the distinct plurals of the areas' kinds with `and`, and returns `Counties` for an empty list. [administrative-area-kind.ts:export const administrativeAreaPluralForState]

### agencies.ts

- `loadAgencyFinderResults(): Promise<AgencyFinderResult[]>` reads `agency_id`, `name`, `state`, `area_name`, `city`, `zip_code` and `path` from `public.site_agency_page` and maps them to `id`, `name`, `state`, `administrativeArea`, `city`, `zipCode` and `canonicalPath`. [agencies.ts:from public.site_agency_page] [agencies.ts:zip_code as postal_code,]

### agency-civil-case-rows.ts

- Type `CivilCaseRow`: `id`, `slug`, optional `title`, `cause_number`, `filed_date`, `date_terminated`, `court`, plus `outcome`, `caseUrl`, `personnel`, `personnelNames`. [agency-civil-case-rows.ts:CivilCaseRow]
- Type `CivilCasePersonnelRef`: `href`, `id`, `name`. [agency-civil-case-rows.ts:CivilCasePersonnelRef]
- `buildAgencyCivilCaseRows(data)` takes the result of `loadAgencyDetail` and turns `data.civilCases` into one `CivilCaseRow[]` keyed by case id. It is synchronous and reads no database. [agency-civil-case-rows.ts:buildAgencyCivilCaseRows]
- Type `StaffOtherJobCaseLink`: one row per case, person and case agency, as `loadAgencyDetail` reads it: `civil_case_id`, the case fields `slug`, `title`, `cause_number`, `filed_date`, `date_terminated`, `court`, `outcome`, `case_path`, the person fields `personnel_id`, `first_name`, `last_name`, `personnel_path`, and the case agency fields `case_agency_id`, `case_agency_name`, `case_agency_path`. Every field except `civil_case_id` is nullable. [agency-civil-case-rows.ts:export type StaffOtherJobCaseLink]
- Type `StaffOtherJobCaseAgency`: `id`, `name`, `href`. [agency-civil-case-rows.ts:export type StaffOtherJobCaseAgency]
- Type `StaffOtherJobPerson`: `id`, `name`, `href`, `caseAgencies`. [agency-civil-case-rows.ts:export type StaffOtherJobPerson]
- Type `StaffOtherJobCaseRow`: `id`, `slug`, `title`, `cause_number`, `filed_date`, `date_terminated`, `court`, `outcome`, `caseUrl`, `staff`. [agency-civil-case-rows.ts:export type StaffOtherJobCaseRow]
- `buildStaffOtherJobCaseRows(links)` groups the links into one `StaffOtherJobCaseRow` per case, one `staff` entry per person in a case, and one `caseAgencies` entry per case agency for that person. It is synchronous and reads no database. [agency-civil-case-rows.ts:export const buildStaffOtherJobCaseRows]
- `lastAgencyCivilCasesPage(rowCounts, pageSize)` returns the largest page count of the given lists, and at least 1. Page N of the agency civil-cases page shows page N of each list. [agency-civil-case-rows.ts:export const lastAgencyCivilCasesPage]

### agency-detail.ts

- Type `AgencyScopedTopicKind`: `"personnel" | "reports" | "civil-cases"`. [agency-detail.ts:export type AgencyScopedTopicKind = "personnel" | "reports" | "civil-cases";]
- `requireAgencyText(value, fieldName, agencyId)` returns the trimmed string or throws. [agency-detail.ts:requireAgencyText]
- `loadAgencyLocationStaticPaths()` reads each agency's `id` and `canonical_path` (its `path`) from `public.site_agency_page`, ordered by `canonical_path`, and returns `{ params: { category, administrativeArea, place, agencySlug } }` from the four path segments. [agency-detail.ts:ap.path as canonical_path] [agency-detail.ts:order by canonical_path]
- `loadAgencyLocationStaticPathsForTopic(kind)` returns the same shape, limited to agencies whose own topic row in `public.page_path` (`page_type = 'topic'`, `entity_kind = 'Agency'`, path equal to the agency path plus `kind` and `/`) is `published`. [agency-detail.ts:loadAgencyLocationStaticPathsForTopic] [agency-detail.ts:topic.path = ap.path || $1 || '/']
- `loadAgencyDetailByRouteParams(params)` builds the agency path from `category`, `administrativeArea`, `place`, `agencySlug`, finds the agency id in `public.site_agency_page` by exact `path`, then returns `loadAgencyDetail(agencyId)`. [agency-detail.ts:loadAgencyDetailByRouteParams]
- `loadAgencyDetail(agencyId)` returns the full agency detail object (raw rows plus derived fields listed below). [agency-detail.ts:loadAgencyDetail]
- `loadAgencyDetail` reads the agency row, its location names and paths, and its staff counts from `public.site_agency_page`, where `agency_id = $1`. `city` is the place name. [agency-detail.ts:ap.place_name as city]
- `loadAgencyDetail` left-joins the published `location` row in `public.page_path` for the agency's place, area and state paths. [agency-detail.ts:place_page.path as location_path] [agency-detail.ts:state_page.path as state_path]
- `loadAgencyDetail` reads every phone row from `public.site_agency_phone`, ordered by `agency_phone_number_id`. [agency-detail.ts:order by agency_phone_number_id]
- `loadAgencyDetail` reads all assignment rows, with the person's name, title, dates and report and adverse action counts, from `public.site_assignment` for the agency, ordered by `agency_personnel_id`. A person's link is the published `personnel` row in `public.page_path`. [agency-detail.ts:from public.site_assignment sa]
- Each assignment row left-joins its own `public.agency_personnel` row and, through `agency_personnel.license_id`, `public.license` and `public.authority_license`. `rosterLicense(assignment)` returns that license's type and status as stored, `null` when `license_id` is null, and throws `agency_personnel {id} has license_id {license_id}, which public.license does not hold.` when the license row is missing. It never reads the person's other licenses. [agency-detail.ts:left join public.license l on l.id = ap.license_id] [agency-detail.ts:export const rosterLicense]
- `loadAgencyDetail` reads the parent federal agency (`id`, `name`, `path`) from `public.site_agency_page` and the published `federal_agency` row in `public.page_path`. [agency-detail.ts:page.page_type = 'federal_agency']
- `loadAgencyDetail` reads the agency's reports from `public.site_report_page` for the review ids linked through `public.review_personnel` to the agency's assignments, newest incident first. [agency-detail.ts:from public.site_report_page r]
- `loadAgencyDetail` reads the agency's civil cases from `public.site_civil_case_scope` with `scope_level = 'agency'` and the agency's path, joined to `public.site_civil_case_page`. [agency-detail.ts:scope.scope_level = 'agency']
- `loadAgencyDetail` reads every person linked to those cases, from any agency, through `public.civil_case_personnel` and `public.site_assignment`. [agency-detail.ts:public.civil_case_personnel ccp]
- `loadAgencyDetail` reads the cases tied to a staff member's job at another agency from `public.site_agency_staff_other_civil_case` where `agency_id` is the agency. [agency-detail.ts:from public.site_agency_staff_other_civil_case other]
- For each of those cases it left-joins the case fields from `public.site_civil_case_page`, the case's published `civil_case` row in `public.page_path`, and the case's links in `public.site_civil_case_personnel` for people who have a `public.site_assignment` row at this agency. Each link gives the person and the agency the case is tied to for that person. [agency-detail.ts:left join public.site_civil_case_personnel link]
- Each link also left-joins the person's published `personnel` row and the case agency's published `agency` row in `public.page_path`. The rows go to `buildStaffOtherJobCaseRows`. [agency-detail.ts:agency_path.path as case_agency_path]
- `loadAgencyDetail` reads the agency's published `topic` rows in `public.page_path` (`entity_kind = 'Agency'`). [agency-detail.ts:topic.entity_id = $1]
- `loadAgencyDetail` also calls `loadCoverageLinksForAgency(agencyId)`. [agency-detail.ts:loadCoverageLinksForAgency]
- Derived fields returned by `loadAgencyDetail`: `employees`, `civilCases`, `staffOtherJobCivilCases`, `reportedReports`, `coverageLinks`, `agencyName`, `agencyState` (the stored `agency.state`), `agencySlug`, `categoryLabel`, `categoryPath`, `agencyPath`, `canonicalAgencyPath`, `administrativeArea`, `administrativeAreaPath`, `placeLabel`, `placePath`, `locationPathId` (the agency's own `public.agency.location_path_id`, read through the join `public.agency agency on agency.id = ap.agency_id`), `topicPaths` (`personnel`, `reports`, `civilCases`), and `counts` (`civilCases`, `staffOtherJobCivilCases`, `reports`, `personnel`, `currentPersonnel`, `formerPersonnel`, `uncertainPersonnel`, `coverage`). `personnel`, `currentPersonnel`, `formerPersonnel` and `uncertainPersonnel` are the agency's `public.site_agency_page` columns `personnel_count`, `current_personnel_count`, `former_personnel_count` and `unknown_personnel_count`. Each staff count counts distinct people, not `agency_personnel` rows. The site computes no staff count. [agency-detail.ts:administrativeAreaPath] [agency-detail.ts:data.agency.personnel_count as number]
- `employees` has one item per person. Each has `entry` (the person's first assignment row: `id`, `personnel_id`, `badge_number`, `start_date`, `end_date`, `title`, `license`), `assignments` (all of the person's assignment rows at this agency, in sort order), `officer` (`id`, `first_name`, `last_name`, `path`), `reportCount`, `adverseActionCount` (`public.site_assignment.person_adverse_action_count`) and `rating` (always `null`). [agency-detail.ts:rating: null as number | null]
- Each `civilCases` item is the case row plus `caseUrl` (its published page path or `null`) and `officers` (each with `id`, names, the assignment `title` and a `path` that is `null` when the person's page is not published). [agency-detail.ts:caseUrl: record.case_path]
- Each `reportedReports` item has `id`, `title`, `incidentDate` and `url` (its published page path or `null`). [agency-detail.ts:url: report.path]
- `staffOtherJobCivilCases` is the result of `buildStaffOtherJobCaseRows` on the staff-other-job links. It is a separate list with its own count and is never added to `civilCases`. [agency-detail.ts:const staffOtherJobCivilCases = buildStaffOtherJobCaseRows(]
- `topicPaths` holds each published topic page's path, keyed by the path segment after the agency path, and `undefined` for a topic with no published page. [agency-detail.ts:path.slice(agencyPath.length, -1)]

### ai-complaint-summary.ts

- Type `AiComplaintSummary`: `summary` and `source` (`{ sourcePage }`). [ai-complaint-summary.ts:AiComplaintSummary]
- `requireAiComplaintSummary(value): AiComplaintSummary | null` returns `null` for `null`, otherwise validates the value and returns the same object. [ai-complaint-summary.ts:requireAiComplaintSummary]
- Type `ComplaintSummaryUnavailability`: `reason`, `sourceUrl`, `checkedAt`, `detail`. The reasons are `missing_copy`, `pending`, `retrieval_failed`, `authentication_failed`, `generation_failed`, `available_unsummarized`. [ai-complaint-summary.ts:available_unsummarized]
- `requireComplaintSummaryUnavailability(value, summary): ComplaintSummaryUnavailability | null` returns `null` for `null`, otherwise validates the value and returns the same object. [ai-complaint-summary.ts:requireComplaintSummaryUnavailability]

### annotation-contract.json

- Static JSON with five top-level keys: `generatedBy`, `annotation`, `annotationRecord`, `sourceValues`, `records`. [annotation-contract.json:"annotationRecord"]
- `generatedBy` names the intake script that publishes the file. [annotation-contract.json:publish-data-annotation-contract.ts]
- `annotation` is a JSON Schema `oneOf` with three variants set by the `type` const: `warning`, `error`, `correction`. All require `field`, `value`, `message`, `source_namespace`, `source_record_id`, `type`; `correction` also requires `replacement_value`; `evidence` is optional. [annotation-contract.json:"const": "correction"]
- `annotationRecord` is a JSON Schema for a stored annotation row with `id`, `subject_kind`, `subject_id`, `producer_namespace`, `producer_record_id`, `source_namespace`, `source_record_id`, `type`, `field`, `value`, `replacement_value`, `message`, `evidence`, `status`, `personnel_id`, `agency_id`, `review_id`, `civil_case_id`, `location_path_id`, `federal_agency_id`, `licensing_authority_id`, `links`, `display_value`, `display_replacement_value`. [annotation-contract.json:"producer_record_id"] [annotation-contract.json:"display_replacement_value"]
- `sourceValues` is a JSON Schema for an object whose values each require `value`, `effective_value`, `source_namespace`, `source_record_id`. [annotation-contract.json:"effective_value"]
- `records` lists 36 `{ kind, table, primaryKey }` entries. The kinds are `LocationPath`, `LocationPathGeometry`, `LocationPathAlias`, `StateFilingPeriod`, `Agency`, `Personnel`, `AgencyPersonnel`, `LicensingAuthority`, `LicensingAuthorityExplanation`, `AuthorityLicense`, `License`, `LicenseAction`, `PersonnelEducation`, `PersonnelPhoto`, `CoverageHomepageWindow`, `CoverageHomepagePlacement`, `CoverageLink`, `CoverageLinkAgencyPersonnel`, `AgencyPhoneNumber`, `AgencyAlternateName`, `FederalAgency`, `CivilCase`, `CivilCasePersonnel`, `CivilCaseLink`, `Review`, `ReviewPersonnel`, `ReviewLink`, `PoliceBeat`, `Arrest`, `ArrestAgencyPersonnel`, `ArrestCharge`, `ArrestIncident`, `ArrestOffense`, `CensusTractHouseholdIncome`, `HouseholdIncomeBand`, `DataAnnotationType`. [annotation-contract.json:"DataAnnotationType"]
- The tables named in `records` are `public.location_path`, `public.location_path_geometry`, `public.location_path_alias`, `public.state_filing_period`, `public.agency`, `public.personnel`, `public.agency_personnel`, `public.licensing_authority`, `public.licensing_authority_explanation`, `public.authority_license`, `public.license`, `public.license_action`, `public.personnel_education`, `public.personnel_photo`, `public.coverage_homepage_windows`, `public.coverage_homepage_placements`, `public.coverage_links`, `public.coverage_link_agency_personnel`, `public.agency_phone_numbers`, `public.agency_alternate_name`, `public.federal_agency`, `public.civil_cases`, `public.civil_case_personnel`, `public.civil_case_links`, `public.reviews`, `public.review_personnel`, `public.review_links`, `public.police_beat`, `public.arrest`, `public.arrest_agency_personnel`, `public.arrest_charge`, `public.arrest_incident`, `public.arrest_offense`, `public.census_tract_household_income`, `public.household_income_band`, `public.data_annotation_type`. [annotation-contract.json:public.location_path_geometry]
- Every primary key is `id` except `location_path_id` (for `LocationPath`, `LocationPathGeometry` and `StateFilingPeriod`), `alias_path` (for `LocationPathAlias`) and `type` (for `DataAnnotationType`). [annotation-contract.json:"alias_path"]

### annotation-values.js

- JSDoc types `DataAnnotation` and `AnnotationEntry` (a `DataAnnotation` plus `canonical_id`, `entity_kind`, `record_url` (a string, or `null` when the record has no public page), `record_label`, `source_provider`). They are not runtime exports. [annotation-values.js:AnnotationEntry]
- `parseAnnotations(value)` checks that the value is an array whose entries match `contract.annotation` and returns the same array. [annotation-values.js:parseAnnotations]
- `annotationValue(value)` returns a string as it is and passes anything else through `JSON.stringify`. [annotation-values.js:annotationValue]
- `annotationDisplay(entry)` returns `{ field, showValues, value?, replacement_value?, message, evidence? }` for public display. [annotation-values.js:annotationDisplay]
- `filterAnnotations(entries, provider = "", type = "")` keeps entries whose `source_namespace` equals `provider` and whose `type` equals `type`, when each is given. [annotation-values.js:filterAnnotations]
- `paginateAnnotations(entries, page)` returns the `PAGE_SIZE`-entry slice for a 1-based page. [annotation-values.js:paginateAnnotations] [annotation-values.js:page * PAGE_SIZE]
- `annotationsCsv(entries)` returns CSV text with the columns `source_provider`, `source_record_id`, `record_url`, `field`, `reported_value`, `type`, `message`, `replacement_value`, `evidence`. [annotation-values.js:reported_value]
- `storedDate(stored)` returns `YYYY-MM-DD` from the local calendar fields of a `Date`, or `stored` unchanged. It never substitutes `data_source_values` evidence. [annotation-values.js:storedDate]
- `isReportedDate(value)` is true only for a `YYYY-MM-DD` string that is a real calendar date. [annotation-values.js:isReportedDate]
- `authorityAnnotations(entries, authorityId)` keeps entries whose `entity_kind` is `LicensingAuthority` with `canonical_id` equal to `authorityId`; the site never assigns a note to an authority by its source. [annotation-values.js:authorityAnnotations]
- `annotationFromRecord(record)` projects a stored annotation row to a `DataAnnotation` and validates it with `parseAnnotations`. [annotation-values.js:annotationFromRecord]
- `annotationRecordLabel(entry)` returns the excluded record's `name` (or its `kind` and `key`) for the field `excluded_records`, otherwise `entry.record_label`. [annotation-values.js:annotationRecordLabel]
- `annotationNoteLabel(entry)` returns `Warning`, `Data error` or `Correction` from the stored `type`. [annotation-values.js:annotationNoteLabel]

### annotation-views.ts

- `annotationFilters(entries, authorityId?)` returns one `{ parts, provider, type, entries }` filter for each provider crossed with the types all, `warning`, `error`, `correction`. [annotation-views.ts:annotationFilters]
- `annotationPages(entries, authorityId?)` returns one `{ parts, provider, type, entries, filterParts, page, pageCount, rows }` object per page of each filter. [annotation-views.ts:annotationPages]
- `annotationHref(base, parts)` returns `base` plus `parts` and a trailing `/`, or `base` when `parts` is empty. [annotation-views.ts:annotationHref]

### arrest-beats.ts

- Type `BeatBoundary`: `code`, `name`, `geometry` (a GeoJSON `Polygon` or `MultiPolygon`). [arrest-beats.ts:BeatBoundary]
- Type `BeatMap`: `beats` (each boundary plus `count` and `anchor`). It has no total and no count of arrests with no beat. [arrest-beats.ts:BeatMap]
- `buildBeatMap(rows): BeatMap` takes one scope's beat rows, each with `code`, `name` and `geometry` (from `police_beat`) and `count` (the row's `arrest_count`), checks each row and adds an interior label point. [arrest-beats.ts:buildBeatMap]

### arrest-income.ts

- Type `IncomeRow`: `bucket` (the `household_income_band.id`), `arrestCount` (the row's stored `arrest_count`), `label` (the stored `household_income_band.label`). [arrest-income.ts:export type IncomeRow]
- `incomeTable(scopeId, rows): IncomeRow[]` takes one scope's `income_band` rows and returns them in the order given. `scopeId` is the scope's `agency_personnel_id`. [arrest-income.ts:export const incomeTable]

### arrest-profiles.ts

- Type `ArrestProfileRecord`: one arrest scope. `agency` (`name`, `href`: the agency's published page path or `null`), `coverage` (`source`, `firstMonth`, `lastMonth`, `totalArrests`, `chargeRows`, `distinctChargeRecords`, `arrestsWithoutBeat`, `arrestsWithoutIncomeBand`), `breakdowns`, optional `beatMap`. [arrest-profiles.ts:ArrestProfileRecord]
- Type `ArrestProfile`: `ArrestProfileRecord` plus `id` and `assignmentId`, both the scope's `site_arrest_coverage.agency_personnel_id`, and `incomeRows` (`IncomeRow[]`), the scope's stored income rows. [arrest-profiles.ts:assignmentId: string;] [arrest-profiles.ts:incomeRows: IncomeRow[];]
- Type `AgencyArrestProfile`: `ArrestProfileRecord` plus `agencyId`; it has no `id`. [arrest-profiles.ts:AgencyArrestProfile]
- `beatMapFromRows(beatRows): BeatMap | undefined` takes one scope's `arrest_beat` rows left-joined to `police_beat` (`bucket`, `arrest_count`, `code`, `name`, `geometry`) and returns the scope's map, or `undefined` for no rows. It computes no count. [arrest-profiles.ts:export const beatMapFromRows]
- `loadArrestProfilesForPersonnel(personnelId): Promise<ArrestProfile[]>` reads every `site_arrest_coverage` row that has an `agency_personnel_id`, joined to `public.agency_personnel` and `public.agency`, with the agency's published `agency` row in `public.page_path` left-joined, and those scopes' `site_arrest_breakdown` rows; it groups by person in memory and returns that person's records or `[]`. [arrest-profiles.ts:from public.site_arrest_coverage coverage]
- `loadArrestProfilesForAgency(agencyId): Promise<AgencyArrestProfile[]>` reads every `site_arrest_coverage` row whose `agency_personnel_id` is null (an agency's own scope) by the same query, with those scopes' `site_arrest_breakdown` rows, and returns that agency's one record or `[]`. It sums no personnel scopes. [arrest-profiles.ts:await loadScopes(client, "agency")]
- Record fields and their source: `coverage.source` `source_namespace`; `firstMonth`, `lastMonth` `first_month`, `last_month`; `totalArrests` `arrest_count`; `chargeRows`, `distinctChargeRecords` `charge_row_count`, `distinct_charge_record_count`; `arrestsWithoutBeat` `arrest_without_beat_count`; `arrestsWithoutIncomeBand` `arrest_without_income_band_count`, read for every scope. `breakdowns` holds each `bucket` with its count for the dimensions `year` (`by_year`), `month` (`by_month`), `iso_week` (`by_iso_week`), `day_of_week` (`by_day_of_week`), `hour` (`by_hour`), `charge_level` (`arrests_by_level`, `charge_rows_by_level`, `distinct_charge_records_by_level`) and `charge_literal` (`arrests_by_offense`, `charge_rows_by_offense`, `distinct_charge_records_by_offense`); a key is present only when the scope has rows. The loader reads no `source_district`, `charge_code`, `beat_status` or `residential_tract` rows. [arrest-profiles.ts:const dimensionKeys]
- `incomeRows` (personnel records only): the scope's rows of `site_arrest_breakdown` with `dimension = 'income_band'`, left-joined to `household_income_band` on `household_income_band.id = bucket` and sorted by `household_income_band.lower_limit`; one `{ bucket, arrestCount, label }` for each row, and `[]` when the scope has none. The agency load reads no `income_band` rows. [arrest-profiles.ts:left join public.household_income_band band on band.id = breakdown.bucket]

### assignment-status.js

- `formatAssignmentDate(value)` formats a valid `YYYY-MM-DD` date as a short `en-US` date in UTC and returns any other value unchanged. The file has no other export: it does not compute current, former or uncertain employment. [assignment-status.js:formatAssignmentDate]
- `formatAssignmentDate(value)` formats a valid reported date as, for example, "Jan 5, 2024" in UTC, and returns any other value unchanged. [assignment-status.js:formatAssignmentDate]

### build-payloads.ts

- Type `LocationChildPayload`: `childCount`, `coverage`, `label`, `path`, and optional `kind`, `mapPoint`. [build-payloads.ts:LocationChildPayload]
- Type `LocationMapBounds`: `maxLat`, `maxLng`, `minLat`, `minLng`. [build-payloads.ts:LocationMapBounds]
- Type `LocationMapPoint`: `lat`, `lng`. [build-payloads.ts:LocationMapPoint]
- Type `LocationAgencyPayload`: `civilCases`, `id`, `name`, `path`, `personnel`, `reports`, `slug`, and optional `address`, `administrativeArea`, `city`, `mapPoint`. [build-payloads.ts:LocationAgencyPayload]
- Type `LocationCoveragePayload`: `agencies`, `civilCases`, `personnel`, `reports`. [build-payloads.ts:LocationCoveragePayload]
- Type `LocationPagePayload`: `coverage`, `displayName`, `level`, `listPath`, `locationPathId`, `parentPagePath`, `path`, `state`, `stateLabel`, `statePagePath`, `topicPaths`, and optional `administrativeArea`, `administrativeAreaKind`, `administrativeAreaPlural`, `administrativeAreaSlug`, `agencies`, `children`, `mapBounds`, `parentPath`. [build-payloads.ts:LocationPagePayload]
- `listPath` is the location's published `location_list` page path, or `null`. `parentPagePath` and `statePagePath` are the parent's and the state's path when that location page is published, or `null`. `topicPaths` maps each topic with a published `topic` page to that page's path. [build-payloads.ts:topicPaths: Partial<Record<LocationTopic, string>>;]
- Types `StateMapRow` (`agencyCount`, `displayName`, `path`, `stateCode`), `ReportArchiveRow` (`path`, `reportPaths`, `scopeLevel`) and `ReportPageRoute`. [build-payloads.ts:export type ReportArchiveRow]
- `buildLocationPayloads(rows, agencyRows, topicRows)` builds the location payloads from already-read rows and reads no database. [build-payloads.ts:export const buildLocationPayloads]
- Type `ReportSummaryPayload`: the report fields copied by `loadReportSummaries` (see `reports.ts`). [build-payloads.ts:ReportSummaryPayload]
- `loadReportArchiveRows()` reads the published `topic` rows (`reports/`) of `public.site_topic_page` and the published `report_archive` rows of `public.site_report_archive_page`, with their reports from `public.site_report_archive_report`. A `reports/` topic row lists the reports of its scope's `year` archives. `loadStateMapRows()` reads `public.site_state_map`. [build-payloads.ts:loadReportArchiveRows] [build-payloads.ts:link.archive_level === "year"]
- `loadPublishedLocationPagePaths()` returns the set of published `public.page_path` paths with `entity_kind = 'LocationPath'` and page type `location`, `topic` or `report_archive`. [build-payloads.ts:export const loadPublishedLocationPagePaths]
- `loadReportPageRoutes()` returns one `{ category, administrativeArea, place, year, month, day, slug, path }` per report whose `report` `public.page_path` row is published, from the segment columns of `public.site_report_page`; it throws when a report is not at a place. [build-payloads.ts:loadReportPageRoutes]
- Type `LocationTopic`: `"civil-cases"` or `"reports"`. [build-payloads.ts:LocationTopic]
- `loadLocationBuildPayloads(): Promise<LocationPagePayload[]>` reads `public.site_location_page` for rows whose `location` row in `public.page_path` is `published`, the `public.site_agency_page` agencies of each place, and the published `topic` rows of `public.site_topic_page` for states, areas and places. `administrativeAreaKind` and `administrativeAreaPlural` come from `administrative-area-kind.ts`, applied to each area's `display_name`. [build-payloads.ts:from public.site_location_page l]
- `loadReportSummaryBuildPayloads(): Promise<ReportSummaryPayload[]>` reads `public.site_report_page` and `public.site_report_personnel`, ordered by incident date descending then `review_id`, and throws when a report is not at a place. [build-payloads.ts:from public.site_report_page]

### civic-index.ts

- Constant `civicIndexCollator`: `Intl.Collator("en", { numeric: true, sensitivity: "base" })`. [civic-index.ts:export const civicIndexCollator]
- Types `CivicIndexLevel`, `CivicIndexScope`, `CivicScopedTopicKind`, `CivicCoverageMetric`, `CivicTopicRole`, `VolunteerScope`. [civic-index.ts:export type CivicScopedTopicKind]
- Types `CivicStatCell`, `CivicJumpCell`, `CivicPendingTopic`, `CivicIndexColumn`, `CivicIndexRow`, `CivicIndexMapPoint`. [civic-index.ts:export type CivicIndexMapPoint]
- Type `CivicIndexModel`: `breadcrumbs`, `columns`, `coverage`, `description`, `drilldownLabel`, `indexLabel`, `jumpCell`, `jurisdictionLabel`, `level`, optional `locationPathId` (the location row's own `location_path_id`; the federal index has none), `map`, `pagePath`, `pendingTopics`, `rows`, `statCells`, `title`. [civic-index.ts:export type CivicIndexModel]
- `buildHelpCollectHref(pagePath, scope, entitySlug)` returns a `/volunteer/` link with `source`, `scope` and the scope-named query values. [civic-index.ts:export const buildHelpCollectHref]
- Type `CivicJumpCell`: `browse` (`{ href, label }`, or `null` when the location has no published `location_list` page), `count`, `label`, `options`, `placeholder`, `selectLabel`. [civic-index.ts:browse: { href: string; label: string } | null;]
- `buildStatCells({ coverage, scope, topicPaths })` returns stat cells in the order agencies (left out for `place`), personnel, reports, civil cases. Each cell shows the recorded count, including 0. [civic-index.ts:export const buildStatCells]
- `buildStatCells` links the reports and civil cases cells only when `topicPaths` holds that topic, that is, when intake publishes the topic page; the link is that page's path. [civic-index.ts:href: topicPaths.reports,]
- `buildPendingTopics(pagePath, scope, entitySlug)` always returns four topics: `budget`, `liability-costs`, `fatal-force-incidents`, `outcomes-by-income`. [civic-index.ts:export const buildPendingTopics]
- `buildStateCivicIndex(state)` is async and resolves to the state-level `CivicIndexModel` built from a location payload's `children`. [civic-index.ts:export const buildStateCivicIndex = async]
- `buildAdministrativeAreaCivicIndex(area)` is async and resolves to the county-level model built from `children`. [civic-index.ts:export const buildAdministrativeAreaCivicIndex = async]
- `buildPlaceCivicIndex(place)` is async and resolves to the place-level model built from `agencies`. [civic-index.ts:export const buildPlaceCivicIndex = async]

### civic-scoped-routes.ts

- `loadStateScopedPaths()` returns `{ params: { category } }` for each state payload. `loadStateListPaths()`, `loadAdministrativeAreaListPaths()` and `loadPlaceListPaths()` return the same params for locations whose `listPath` is not `null`, that is, whose `location_list` row is `published`. [civic-scoped-routes.ts:export const loadStateScopedPaths = async] [civic-scoped-routes.ts:location.listPath !== null]
- `loadStateScopedPathsForTopic(kind)` returns the same shape for states whose `topicPaths` holds `kind`. [civic-scoped-routes.ts:loadStateScopedPathsForTopic]
- `loadRequiredLocationByPath(path, expectedLevel)` returns the location payload with that exact path and level, or throws. [civic-scoped-routes.ts:loadRequiredLocationByPath]
- `loadAdministrativeAreaScopedPaths()` returns `{ params: { category, administrativeArea } }` for every `administrative_area` payload. [civic-scoped-routes.ts:export const loadAdministrativeAreaScopedPaths = async]
- `loadAdministrativeAreaScopedPathsForTopic(kind)` is the same, filtered by `topicPaths`. [civic-scoped-routes.ts:loadAdministrativeAreaScopedPathsForTopic]
- `loadPlaceScopedPaths()` returns `{ params: { category, administrativeArea, place } }` for every `place` payload. [civic-scoped-routes.ts:export const loadPlaceScopedPaths = async]
- `loadPlaceScopedPathsForTopic(kind)` is the same, filtered by `topicPaths`. [civic-scoped-routes.ts:loadPlaceScopedPathsForTopic]

### civic-topic-records.ts

- Type `CivicTopicKind`: `"budget" | "civil-cases" | "fatal-force-incidents" | "liability-costs" | "outcomes-by-income"`. [civic-topic-records.ts:export type CivicTopicKind]
- Types `CivicTopicAgencyRef` and `CivicTopicPersonnelRef`: `href`, `id`, `name`. [civic-topic-records.ts:export type CivicTopicPersonnelRef]
- Type `CivicCivilCaseRecord`: `agencies`, `court`, `dateTerminated`, `filedDate`, `href`, `id`, `personnel`, `searchText`, `title`. [civic-topic-records.ts:export type CivicCivilCaseRecord]
- Type `CivicTopicRecords`: for `civil-cases`, `rows` of `CivicCivilCaseRecord` and a numeric `totalCount`; for the other kinds, empty `rows` and `totalCount: null`. Both have `emptyLabel`, `kind`, `title`. [civic-topic-records.ts:export type CivicTopicRecords]
- `loadCivicTopicRecords(model, kind)` returns the records for a civic page. Only `civil-cases` reads the database. [civic-topic-records.ts:export const loadCivicTopicRecords]
- For `civil-cases` it reads `public.site_civil_case_scope` where `scope_path` is `model.pagePath`, ordered by `filed_date desc, title asc, cause_number asc`; a case links to its page only when its `civil_case` row in `public.page_path` is `published`. [civic-topic-records.ts:where scope.scope_path = $1]
- For `civil-cases` it takes `totalCount` from the number of rows read. [civic-topic-records.ts:totalCount: civilCases.length]
- For `civil-cases` it reads each case's agencies and people from `public.site_civil_case_personnel`; each links only when its own `page_path` row is `published`, and is text otherwise. [civic-topic-records.ts:from public.site_civil_case_personnel link]
- Agency and person references have a nullable `href`. [civic-topic-records.ts:CivicTopicAgencyRef]

### civil-cases.ts

- Constant `CIVIL_CASES_PAGE_SIZE = 25`. [civil-cases.ts:CIVIL_CASES_PAGE_SIZE = 25]
- Type `CivilCaseListItem`: `id`, `slug`, `path`, `title`, `cause_number`, `court`, `filed_date`, `date_terminated`, `claims_summary`. [civil-cases.ts:export type CivilCaseListItem]
- `loadCivilCaseList(): Promise<CivilCaseListItem[]>` reads `public.site_civil_case_page` for the cases with a published `civil_case` `public.page_path` row, with no limit. `path` is that row's `path`. [civil-cases.ts:export const loadCivilCaseList] [civil-cases.ts:case_path.path,]

### civil-litigation-detail.ts

- Type `CivilCaseCoverageLink`: `id`, `title`, `url`. [civil-litigation-detail.ts:export type CivilCaseCoverageLink]
- Type `CivilCaseDetailOfficer`: `id`, `title`, `first_name`, `last_name`, `path` (the published `personnel` `public.page_path` path, or null). [civil-litigation-detail.ts:export type CivilCaseDetailOfficer]
- Type `CivilCaseDetailAgency`: `id`, `name`, `city`, `state`, `path` (the published `agency` `public.page_path` path, or null). [civil-litigation-detail.ts:export type CivilCaseDetailAgency]
- Type `CivilCaseDetail`: `civilCase`, `officers`, `agencies`, `agencyLocationPathIds`, `coverageLinks`. [civil-litigation-detail.ts:export type CivilCaseDetail]
- `loadCivilCaseDetail(path): Promise<CivilCaseDetail | null>` reads the case whose published `civil_case` `public.page_path` row has that path, from `public.site_civil_case_page` joined to `public.civil_cases` (for the complaint summary columns) and `public.location_path`. `location_path` is the incident location's published `location` page path, or null; `location_name` is always set. [civil-litigation-detail.ts:from public.site_civil_case_page v]
- `loadCivilCaseDetail` reads the case's links from `public.civil_case_links`. [civil-litigation-detail.ts:from public.civil_case_links]
- `loadCivilCaseDetail` reads the case's people from `public.site_civil_case_personnel`, each with its own published `personnel` `public.page_path` row left-joined. [civil-litigation-detail.ts:from public.site_civil_case_personnel v]
- `loadCivilCaseDetail` reads the case's agencies from `public.site_civil_case_personnel`, `public.agency` and `public.location_path`, with each agency's published `agency` `public.page_path` row left-joined. [civil-litigation-detail.ts:public.agency agency]

### coverage.ts

- Type `CoverageLink` is re-exported from `release-news.ts`. [coverage.ts:export type { CoverageLink }]
- `loadReleaseCoverage()` returns `{ articles, agencies, personnel, officers, home, ranking }` for all news coverage. [coverage.ts:const loadReleaseCoverage = () =>]
- `loadReleaseCoverage` reads every row of `public.coverage_links`. [coverage.ts:from public.coverage_links]
- `loadReleaseCoverage` reads `public.coverage_link_agency_personnel` joined to `public.agency_personnel` and `public.personnel`, and left-joins the person's published `personnel` `public.page_path` row for the officer `path`. [coverage.ts:from public.coverage_link_agency_personnel r join public.agency_personnel a]
- `loadReleaseCoverage` reads the newest row of `public.coverage_homepage_windows`. [coverage.ts:from public.coverage_homepage_windows order by window_end desc limit 1]
- `loadReleaseCoverage` reads that window's placements from `public.coverage_homepage_placements`, up to the window's `placement_count`, in position order. A placement is read only when its `public.reached_record` row for `public.coverage_links` is `published`. [coverage.ts:from public.coverage_homepage_placements placement] [coverage.ts:and reached.published]
- `loadCoverageLinksForAgency(id)` returns the sorted coverage links for an agency id. [coverage.ts:export const loadCoverageLinksForAgency]
- `loadCoverageLinksForOfficer(id)` returns the sorted coverage links for a personnel id. [coverage.ts:export const loadCoverageLinksForOfficer]
- `loadHomepageNews()` returns the homepage articles in placement order, each selected with an empty assignment list. [coverage.ts:export async function loadHomepageNews]

### data-annotations.ts

- `collectDataAnnotations(client: PoolClient): Promise<AnnotationEntry[]>` builds one entry per active annotation in `public.site_annotation`. It uses the database client passed in. [data-annotations.ts:export async function collectDataAnnotations]
- `loadDataAnnotations()` returns the result of `collectDataAnnotations` run through `withDb`. [data-annotations.ts:export function loadDataAnnotations()]
- `collectDataAnnotations` runs one query that joins `public.site_annotation` to `public.data_annotation` on the annotation id. It returns one entry per `site_annotation` row, ordered by annotation id. [data-annotations.ts:from public.site_annotation s]
- The same query reads each owner's label from its own table: `agency.name`, `civil_cases.title`, `federal_agency.name`, `licensing_authority.name`, `location_path.display_name`, the joined `personnel` name parts, or `reviews.title`. [data-annotations.ts:union all select 'Review', id, title from public.reviews]
- `record_url` is `public.site_annotation.record_url` as stored: the page intake names for the annotation's attachment row, or `null` when that row has no published page. For a licensing authority intake stores the `data-annotations/` page under the authority's page. The site builds no annotation link and reads no `page_path` row for it. [data-annotations.ts:s.record_url, l.label as record_label]

### federal-agencies.ts

- Type `FederalAgencySummary`: `branchCount`, `currentPersonnelCount`, `civilCaseCount`, `civilCaseIds`, `id`, `name`, `path`, `personnelCount`, `reportCount`, `slug`. [federal-agencies.ts:export type FederalAgencySummary]
- Type `FederalAgencyBranch`: optional `address`, `administrativeArea`, `city`, `state`, plus `civilCaseCount`, `id`, `name`, `path` (`string | null`), `personnelCount`, `reportCount`. [federal-agencies.ts:export type FederalAgencyBranch]
- Type `FederalAgencyDetail`: `FederalAgencySummary` plus `branches` and `topicPaths`. [federal-agencies.ts:export type FederalAgencyDetail]
- Type `FederalAgencyListTopicKind`: `"personnel" | "reports" | "civil-cases"`, the topics whose route has a `topic` row in `public.page_path`. [federal-agencies.ts:export type FederalAgencyListTopicKind]
- Types `FederalAgencyIndexColumn`, `FederalAgencyIndexMetric`, `FederalAgencyIndexRow` (its `href` is `null` for a child agency without a published page). [federal-agencies.ts:export type FederalAgencyIndexMetric]
- Type `FederalAgencyIndexModel`: `breadcrumbs`, `charts`, `columns`, `description`, `heading`, `metrics`, `pagePath`, `rows`, `rowsLabel`, `searchLabel`, `searchPlaceholder`, `title`, and optional `isFieldOfficesTable`. [federal-agencies.ts:isFieldOfficesTable?: boolean]
- Type `FederalAgencyTopicKind`: `"personnel" | "reports" | "budget" | "civil-cases" | "liability-costs" | "outcomes-by-income"`. [federal-agencies.ts:export type FederalAgencyTopicKind]
- `loadFederalAgencySummaries()` returns every federal agency with a published `federal_agency` row in `public.page_path`, with counts of child agencies, personnel, reports and civil cases. It reads `public.site_federal_agency_page` and `public.site_civil_case_scope`. [federal-agencies.ts:export const loadFederalAgencySummaries]
- `loadFederalAgencyDetailBySlug(slug)` returns one federal agency with its child agencies as `branches`, or `null`. It reads the summary row, `public.site_federal_branch` joined to `public.site_agency_count`, and the agency's `published` `topic` rows in `public.page_path`. [federal-agencies.ts:export const loadFederalAgencyDetailBySlug]
- `topicPaths` holds each published topic page's path, keyed by the path segment after the agency path; a topic with no published page has no key. [federal-agencies.ts:path.slice(totals.path.length, -1)]
- `loadFederalAgencyStaticPathsForTopic(kind)` returns `{ params: { slug } }` for each federal agency whose `federal_agency` row and whose topic row (path equal to the agency path plus `kind` and `/`) in `public.page_path` are both `published`. It throws on a federal agency path that is not `/federal/{slug}/`. [federal-agencies.ts:topic.path = agency.path || $1 || '/'] [federal-agencies.ts:Federal agency page path ${path} is malformed.]
- `loadFederalAgencyTopicPage(slug, kind)` returns `loadFederalAgencyDetailBySlug(slug)` and throws when the agency is missing or its `topicPaths[kind]` is not exactly `/federal/{slug}/{kind}/`. [federal-agencies.ts:federalAgency.topicPaths[kind] !== path]
- `buildFederalCivicIndex(federalAgencies): CivicIndexModel` builds the `/federal/` page model with no database access. [federal-agencies.ts:export const buildFederalCivicIndex]
- `buildFederalAgencyIndexModel(federalAgencies)` builds the federal agency table model with metric keys `parents`, `leafAgencies`, `personnel`, `civilCases`, `reports`. [federal-agencies.ts:export const buildFederalAgencyIndexModel]
- `buildFederalAgencyDetailIndexModel(federalAgency)` builds the field-office table for one federal agency and is the only builder that sets `isFieldOfficesTable`. Its `personnel`, `civilCases` and `reports` metrics get an `href` (the `topicPaths` path) and `actionLabel` only when `topicPaths` holds that topic. [federal-agencies.ts:export const buildFederalAgencyDetailIndexModel] [federal-agencies.ts:...topicLink(federalAgency.topicPaths["civil-cases"]),]
- `buildFederalAgencyTopicIndexModel(federalAgencies, kind)` builds the `/federal/{kind}/` table model. [federal-agencies.ts:export const buildFederalAgencyTopicIndexModel]
- `buildFederalAgencyDetailTopicIndexModel(federalAgency, kind)` builds the topic table for one federal agency, with rows per child agency. [federal-agencies.ts:export const buildFederalAgencyDetailTopicIndexModel]

### licensing-authority.ts

- Type `StateAuthority`: `id`, `name`, `abbreviation`, `website`, `statePath`, `statePagePath`, `stateName`, `path`, `locationPathId`. `statePagePath` is the state's published `location` page path, or `null`. [licensing-authority.ts:export type StateAuthority] [licensing-authority.ts:state_page.path as "statePagePath"]
- Type `AuthorityRecords`: `licenses` (`licenseType`, `status`, `count`), `actions` (`action`, `count`, `latestDate`), `actionDetails` (`id`, `personnelName`, `personnelPath`, which is `null` unless the person's `page_path` row is published, `licenseTypes`, `action`, `actionDate`, `endDate`, `caseNumber`, `documentUrl`, `allegation`, `violation`, `finding`, `chiefAction`, `sanction`). [licensing-authority.ts:export type AuthorityRecords]
- `requireStateAuthority(rows, statePath)` returns `rows[0]` or throws unless its `path` is the state path followed by `licensing-authority/`. [licensing-authority.ts:export const requireStateAuthority]
- `loadStateAuthority(statePath)` reads `public.site_licensing_authority_page` joined to the authority's `public.page_path` row (`entity_kind` `LicensingAuthority`, `entity_id`, `page_type` `licensing_authority`, `status` `published`, same `path`) by exact `state_path` and returns the one authority. [licensing-authority.ts:from public.site_licensing_authority_page authority]
- `loadStateAuthorityLink(statePath)` returns `null` when the state has no published authority page, otherwise that page's `path`. [licensing-authority.ts:export const loadStateAuthorityLink]
- `loadStateAuthorityPaths()` returns `{ params: { category } }` for every authority whose `page_path` row is published. [licensing-authority.ts:export const loadStateAuthorityPaths]
- `loadAuthorityRecords(authorityId)` returns license counts by type and status from the `license` rows of `public.site_licensing_authority_count`. [licensing-authority.ts:from public.site_licensing_authority_count c]
- `loadAuthorityRecords` returns action counts and latest dates from the `license_action` rows of the same view. [licensing-authority.ts:row.rowKind === "license_action"]
- `loadAuthorityRecords` returns `actionDetails`: the authority's rows of `public.site_licensing_authority_license_action`, one per license action with a case number, document or decision detail, with `licenseTypes` from the view's `license_types`, joined to `public.personnel`, with `personnelPath` from the person's published `page_path` row (`page_type` `personnel`) or `null`, newest first. [licensing-authority.ts:from public.site_licensing_authority_license_action action] [licensing-authority.ts:left join public.page_path person_page]

### licensing.ts

- Type `LicensingAuthority`: `id`, `name`, `abbreviation`, `website`, `href`. [licensing.ts:export type LicensingAuthority]
- Type `License`: `id`, `licenseType`, `status`, `firstAwarded`, `authority`. [licensing.ts:export type License]
- Type `RecordLabel`: `text`, `tone` (`warning`), `href`. [licensing.ts:export type RecordLabel]
- Type `LicenseActionDetails`: `caseNumber`, `documentUrl`, `endDate`, `allegation`, `violation`, `finding`, `chiefAction`, `sanction`. [licensing.ts:export type LicenseActionDetails]
- Type `LicenseTimelineEntry`: `id`, `labels`, `details` (`LicenseActionDetails` or `null`), `action`, `actionDate`, `status`, `licenseId`, `licenseType`. [licensing.ts:export type LicenseTimelineEntry]
- `loadExplanationHrefs()` maps each `public.licensing_authority_explanation` id to `<authority page path>#<explanationAnchor(id)>`, or null when the authority page is not published; loaded once per process. [licensing.ts:export const loadExplanationHrefs]
- `explanationAnchor(id)` is `explanation-` plus the id with every run of characters other than letters, digits, `_` and `-` replaced by `-`. [licensing.ts:export const explanationAnchor]
- `resolveLabels(value, explanationHrefs, subject)` turns stored `labels` into `RecordLabel[]`; it throws on a non-array, a label without string `text` or tone `warning`, or an `explanation_id` that is not in `explanationHrefs`. [licensing.ts:export const resolveLabels]
- `loadAuthorityExplanations(authorityId)` returns the authority's `public.licensing_authority_explanation` rows by `sort_order`, each body rendered from markdown with `createSatteriMarkdownProcessor` from `@astrojs/markdown-satteri`, the renderer Astro installs. [licensing-authority.ts:export const loadAuthorityExplanations]
- Type `PersonnelLicensing`: `licenses`, `timeline`. [licensing.ts:export type PersonnelLicensing]
- `loadLicensingForPersonnel(personnelId)` returns the person's licenses and action timeline from one full load of `public.license`, `public.authority_license`, `public.licensing_authority` and `public.location_path`. [licensing.ts:left join public.licensing_authority la]
- `loadLicensingForPersonnel` reads every row of `public.license_action`, including its license action detail columns. [licensing.ts:from public.license_action] [licensing.ts:case_number, document_url, end_date::text as end_date,]
- An entry's `details` holds the action's license action detail columns, and is `null` when all of them are null. [licensing.ts:const licenseActionDetails]

### personnel-education.ts

- Type `EducationRecord`: `id`, `name`, `completionDate`, `credits`, `sponsorName`, `sponsorInstructor`. [personnel-education.ts:export type EducationRecord]
- `loadEducationForPersonnel(personnelId, { limit, offset })` returns one page of the person's rows from `public.personnel_education`, newest completion date first. [personnel-education.ts:order by completion_date desc nulls last, id]

### personnel-topic-config.ts

- Constant `personnelTopics` has the keys `civil-cases`, `reports` and `training`, each with `description`, `label` and `metric`. Labels and metrics come from `metric-vocabulary`. [personnel-topic-config.ts:export const personnelTopics]
- Type `PersonnelTopic`: the keys of `personnelTopics`. [personnel-topic-config.ts:export type PersonnelTopic]

### personnel.ts

- `loadPersonnelSummaries(): Promise<PersonnelSummary[]>` returns one summary (`id`, `slug`, `path`, `lastName`, `firstName`, `nameSuffix`, `agencyName`) per row of the intake view `public.site_personnel_listing`: a person with a published `personnel` page and a Current row at an agency with a page. `agencyName` is the view's `headline_agency_name`. [personnel.ts:from public.site_personnel_listing listing]
- `loadPersonnelCountsByStatePath()` returns a map from `state_path` to `listed_personnel_count`, read from the intake view `public.site_personnel_state_count`. The view counts each listed person once, under the state `location_path` row that is the parent of the agency place's `administrative_area` parent; it uses the same rule as `loadPersonnelSummaries`, so the per-state counts add up to that list. [personnel.ts:export const loadPersonnelCountsByStatePath] [personnel.ts:from public.site_personnel_state_count]
- `loadPersonnelStaticPaths()` returns one `{ params: { slug } }` per `public.page_path` row with page type `personnel` and status `published`, taking the slug from the stored path. [personnel.ts:export const loadPersonnelStaticPaths]
- `loadPersonnelTopicStaticPaths()` returns one `{ params: { slug, topic } }` per `public.site_topic_page` row of scope kind `personnel` whose person page is published. [personnel.ts:export const loadPersonnelTopicStaticPaths]
- `loadPersonnelTrainingPageStaticPaths()` returns `{ params: { slug, page } }` for pages 2 and up of each published person whose `training` row in `public.site_topic_page` has more than `PAGE_SIZE` records. [personnel.ts:export const loadPersonnelTrainingPageStaticPaths]
- `loadPersonnelPage(slug)` and `loadPersonnelTopicPage(slug, topic)` reload the person by the path `/personnel/{slug}/` from `public.site_personnel_page`, `public.site_assignment`, `public.site_report_personnel`, `public.site_civil_case_scope` and `public.site_topic_page`; a report, civil case or agency is a link when its own `public.page_path` row, joined on `entity_kind`, `entity_id` and its `page_type`, is `published`. [personnel.ts:export const loadPersonnelPage]
- `loadPersonnelPage` also reads the `public.personnel` row, the person's `public.agency_personnel` rows, their agencies from `public.agency`, and the active `AgencyPersonnel` rows of `public.data_annotation`. [personnel.ts:select * from public.personnel where id = $1]
- `loadPersonnelPage` returns `topics`, a map from topic (`reports`, `civil-cases` or `training`) to the path of the person's published `topic` row in `public.page_path` (`entity_kind = 'Personnel'`) and its `site_topic_page.record_count`. [personnel.ts:and topic_path.entity_kind = 'Personnel']
- `loadPersonnelTopicPage` returns `officer` (with its `id`), `topicPath` (the topic row's stored `path`), `personPath` (the person's published page path), `recordCount` (the `site_topic_page.record_count`), and the `reports` or `civilCases` rows of that topic; for `training` both are empty and the page loads its courses with `loadEducationForPersonnel`. [personnel.ts:recordCount: Number(topicPage.record_count)]
- Types `PersonnelTopicKind` (`reports`, `civil-cases` or `training`), `PersonnelReportRow` and `PersonnelCivilCaseRow`; each row's `path` is its published page path or `null`. [personnel.ts:export type PersonnelTopicKind]

### release-news.ts

- Type `SourceReference`: optional `namespace`, `sourceId`, `canonicalId`. [release-news.ts:export type SourceReference]
- Type `Occurrence`: `url`, `title`, `publishedAt`, `sourceName`, `summary`, and optional `namespace`, `sourceId`, `publisherAttribution`, `domainRank`. [release-news.ts:export type Occurrence]
- Type `Relationship`: a `SourceReference` plus `agencyPersonnelId`, `occurrenceUrl`, `confidence`, `notes`, and optional `needsCorrection`. [release-news.ts:export type Relationship]
- Type `ReleaseArticle`: a `SourceReference` plus `preferredUrl`, `normalizedUrl`, `notes`, `occurrences`, `relationships`. [release-news.ts:export type ReleaseArticle]
- Type `Officer`: `path` (the person's published page path, or `null`), `first_name`, `last_name`. [release-news.ts:export type Officer]
- Type `Ranking`: `windowEnd`, `placements`. [release-news.ts:export type Ranking]
- `selectCoverageLink(article, assignments, officers)` returns the article's stored preferred copy (`article.occurrences[article.preferredUrl]`, the `coverage_links.url` row) as `id`, `namespace`, `sourceId`, `url`, `title`, `source_name`, `published_at`, `summary`, `notes`, plus `officers` from the assignments. It does not choose among occurrences. [release-news.ts:export function selectCoverageLink]
- Type `CoverageLink`: the return type of `selectCoverageLink`. [release-news.ts:export type CoverageLink]

### report-archives.ts

- Type `ReportArchiveScope`: `"state" | "county" | "place"`. [report-archives.ts:export type ReportArchiveScope]
- `buildReportArchiveStaticPaths(archives, reports, scope, publishedPaths)` builds one entry per published archive row of `loadReportArchiveRows()` at that scope, and returns `{ params: { category, administrativeArea, place, parts }, props: { locationPathId, pagePath, breadcrumbs, reports, title } }` for each archive page. `publishedPaths` is the set from `loadPublishedLocationPagePaths()`. It reads no database. [report-archives.ts:export const buildReportArchiveStaticPaths] [report-archives.ts:publishedPaths: Set<string>,]

### reports.ts

- `loadReportSummaries(): Promise<ReportSummary[]>` copies each payload from `loadReportSummaryBuildPayloads()` into a `ReportSummary`. It contains no SQL. [reports.ts:export const loadReportSummaries]

### summaries.ts

- Re-exports `loadPersonnelSummaries` from `personnel.ts`. [summaries.ts:loadPersonnelSummaries]
- Re-exports `loadReportSummaries` from `reports.ts`. [summaries.ts:loadReportSummaries]

### types.ts

- Type `PersonnelSummary`: `id`, `path`, `slug`, `lastName`, `firstName`, optional `nameSuffix`, and `agencyName`. [types.ts:export type PersonnelSummary]
- Type `AgencyFinderResult`: `id`, `name`, `state`, `canonicalPath`, and optional `city`, `administrativeArea`, `zipCode`. [types.ts:export type AgencyFinderResult]
- Type `ReportSummary`: `id`, `slug`, `state`, `locationPath`, `canonicalPath`, `year`, `month`, `day`, `administrativeAreaName`, `administrativeAreaSlug`, `placeName`, `placeSlug`, `stateName`, `title`, `incidentDate`, and optional `address`, `latitude`, `longitude`. [types.ts:export type ReportSummary]

## Invariants

### Across files

- No file in this directory builds an agency URL from a location path and a slug. `loadAgencyFinderResults`, `loadAgencyDetail`, `loadAgencyLocationStaticPaths` and `loadAgencyLocationStaticPathsForTopic` take it from `public.site_agency_page.path`; `loadCivicTopicRecords`, `loadCivilCaseDetail`, the arrest profile loaders and the staff-other-job case links take it from the agency's published `agency` row in `public.page_path`, or `null`. [agencies.ts:requireText(agency.path, "canonicalPath", id)] [civic-topic-records.ts:agency_path.path as agency_path] [civil-litigation-detail.ts:left join public.page_path agency_path]
- Agency paths come from `public.site_agency_page.path` and `public.page_path`, and a related row's link is its own published `public.page_path` row. [agency-detail.ts:from public.site_agency_page ap]
- `loadAgencyFinderResults`, `loadAgencyLocationStaticPaths` and `loadAgencyLocationStaticPathsForTopic` read `public.site_agency_page`, which holds only agencies with a published `agency` page row; `loadCivicTopicRecords` reads `public.site_civil_case_scope` and `public.site_civil_case_personnel` and links a case, agency or person only through its own published `public.page_path` row. [agencies.ts:from public.site_agency_page] [civic-topic-records.ts:from public.site_civil_case_scope scope] [civic-topic-records.ts:left join public.page_path case_path]
- `loadCivicTopicRecords`, `loadAgencyDetail`, the personnel page loaders and the federal loaders take their case sets from `public.site_civil_case_scope`; no file in this directory decides which cases belong to a scope. `loadAgencyDetail` takes the staff-other-job cases from `public.site_agency_staff_other_civil_case`. [civic-topic-records.ts:where scope.scope_path = $1] [personnel.ts:and scope.scope_level = 'personnel']
- A state licensing authority must sit on a one-segment state path, and `licensing-authority.ts` also requires its page path to be that state path followed by `licensing-authority/`. `licensing.ts` checks the state path. [licensing-authority.ts:Expected exactly one state licensing authority at]
- These loads cache a promise for the life of the process and drop it when it rejects, so the next call loads again: `loadLocationBuildPayloads`, `loadReportSummaryBuildPayloads`, `loadReportArchiveRows`, `loadPublishedLocationPagePaths`, `loadArrestProfilesForPersonnel`, `loadArrestProfilesForAgency`, `loadReleaseCoverage`, `loadDataAnnotations`, the full licensing load, and the "has rows" set for education. [build-payloads.ts:locationPayloadCache = null;] [licensing.ts:allLicensingPromise = null;] [personnel-education.ts:educatedPersonnelPromise = null;]

### agencies.ts

- Throws `Agency {id} is missing required {field}` when a required field is blank. In `loadAgencyFinderResults` the required fields are `id`, `name`, `state`, `location administrative_area` and `canonicalPath`. [agencies.ts:"location administrative_area",]
- `city` and `zipCode` become `null` when empty. [agencies.ts:agency.postal_code || null]
- Results sort by `name`, then `id`, with `Intl.Collator("en", { sensitivity: "base" })`. [agencies.ts:sensitivity: "base"]

### agency-civil-case-rows.ts

- A case's personnel list has no duplicates by `id`. [agency-civil-case-rows.ts:uniquePersonnel]
- `buildAgencyCivilCaseRows` throws `Civil case {caseId} is missing required linked personnel id.` for a case officer with no `id`, and `Civil case {caseId} is missing required linked personnel name (personnel {id}).` for one with no first or last name. [agency-civil-case-rows.ts:"linked personnel id"]
- A person's link is the person's published `path`, or `null` when that page is not published. [agency-civil-case-rows.ts:href: officer.path || null]
- `outcome` is the stored `civil_cases.outcome`, unchanged; the site does not derive an ongoing or closed status. [agency-civil-case-rows.ts:outcome: caseItem.outcome]
- Both builders sort cases by `filed_date` descending (a missing date sorts last), then by `title` with a numeric, base-sensitivity collator. [agency-civil-case-rows.ts:numeric: true] [agency-civil-case-rows.ts:.sort(compareCases);]
- `buildStaffOtherJobCaseRows` throws `Civil case {caseId} is missing required {field}.` when a link has no `civil_case_id` (case id `unknown`, field `id`), no `slug`, `title` or `filed_date`, no `personnel_id` (field `linked personnel`), no first or last name, no `case_agency_id` or no `case_agency_name`. `[agency-civil-case-rows.ts:case agency name (agency ${caseAgencyId})]`
- `buildStaffOtherJobCaseRows` takes a case's fields from the first link of that case, a person's name and link from the first link of that person in the case, and keeps each case agency once per person. [agency-civil-case-rows.ts:if (!staff.agenciesById.has(caseAgencyId))]
- Inside a case, staff are sorted by last name, first name, then personnel id; a person's case agencies are sorted by name, then id. Both use the same numeric, base-sensitivity collator. [agency-civil-case-rows.ts:compareText(left.lastName, right.lastName) ||]
- Each `href` in a staff-other-job row comes only from that entity's own published `public.page_path` row: `caseUrl` is `case_path`, a person's `href` is `personnel_path`, and a case agency's `href` is `case_agency_path`. Each is `null` when that row is not published, and the page renders the name as text. [agency-civil-case-rows.ts:caseUrl: link.case_path,] [agency-civil-case-rows.ts:href: link.personnel_path,] [agency-civil-case-rows.ts:href: link.case_agency_path,]

### agency-detail.ts

- `requireAgencyText` throws `Agency {id} is missing required {field}` for a blank value. [agency-detail.ts:is missing required]
- `loadAgencyLocationStaticPaths` and `loadAgencyLocationStaticPathsForTopic` return `site_agency_page` rows only, so an agency without a published `agency` page row has no route. A topic route is listed only when its own `page_path` row (`page_type = 'topic'`) is published. [agency-detail.ts:topic.status = 'published']
- `loadAgencyDetailByRouteParams` requires `route category`, `route administrativeArea`, `route place` and `route agencySlug`. [agency-detail.ts:"route administrativeArea"]
- `loadAgencyDetail` requires `id`, `name`, `state`, `slug`, `state display_name`, `state path`, `administrative_area path`, `place path`, `administrative_area`, `city` and `path`; they come from the agency's `public.site_agency_page` row. The three location paths are required in the view, whether or not their pages are published. [agency-detail.ts:"administrative_area path"] [agency-detail.ts:"place path"]
- `categoryPath`, `administrativeAreaPath` and `placePath` are the published `location` page paths of the state, area and place, or `undefined` when that page is not published; the page then renders the label as text. [agency-detail.ts:const placePath: string | undefined = data.agency.location_path ?? undefined;]
- `loadAgencyLocationStaticPaths` throws `Agency {id} has malformed canonical path {path}.` unless the path has four segments. [agency-detail.ts:has malformed canonical path]
- Throws `Agency route {path} did not resolve.` when no `public.site_agency_page` row has the route's path. [agency-detail.ts:did not resolve.]
- Throws `Agency {id} has no published row in site_agency_page.` when no row matches the id. [agency-detail.ts:has no published row in site_agency_page.]
- `agencyPath` and `canonicalAgencyPath` are the same value. [agency-detail.ts:const agencyPath = canonicalAgencyPath]
- `categoryLabel` is the view's `state_name`. [agency-detail.ts:"state display_name"]
- Employees are sorted by last name, first name, start date, end date, then `personnel_id`. [agency-detail.ts:comparePersonnelEntry]
- `reportCount` and `adverseActionCount` cover all of a person's agencies. [agency-detail.ts:adverseActionCount: assignment.person_adverse_action_count]
- A related row is a link when its own `public.page_path` row, joined on `entity_kind`, `entity_id` and its `page_type`, is `published`, and text otherwise. An employee's `officer.path`, a case's `caseUrl`, a case officer's `path`, a report's `url`, the parent federal agency's `path`, and a staff-other-job case's, person's or case agency's link are `null` when that row is not published. [agency-detail.ts:page.status = 'published'] [agency-detail.ts:personnel_path.status = 'published']
- The staff-other-job query uses left joins, so a case with a missing case row or link reaches `buildStaffOtherJobCaseRows`, which throws. [agency-detail.ts:// throws.]
- Results are cached per agency id only when `process.env.NODE_ENV` is `production`; a rejected promise is removed from the cache. [agency-detail.ts:agencyDetailCache.delete(agencyId);]

### ai-complaint-summary.ts

- Throws `Expected a complaint summary or unavailability object.` when a value is not a plain object. Only strict `null` means "absent"; `undefined` throws. [ai-complaint-summary.ts:Expected a complaint summary or unavailability object.]
- Throws `Expected nonblank complaint summary text.` for `summary`, `sourcePage`, `sourceUrl`, `checkedAt` or `detail` that is not a non-blank string. [ai-complaint-summary.ts:Expected nonblank complaint summary text.]
- Throws `AI complaint summary requires an HTTP source URL.` when `sourcePage` or `sourceUrl` is not `http:` or `https:`. [ai-complaint-summary.ts:AI complaint summary requires an HTTP source URL.]
- A `sourcePage` or `sourceUrl` that cannot be parsed as a URL fails with the `TypeError` thrown by the `URL` constructor, not with the message above. [ai-complaint-summary.ts:new URL(value).protocol]
- Throws `AI complaint summary requires a valid source date.` when the date part of `checkedAt` is not a real calendar date. [ai-complaint-summary.ts:AI complaint summary requires a valid source date.]
- Throws `AI complaint summary requires a retrieval timestamp with timezone.` when `checkedAt` has no time or no `Z` or offset. [ai-complaint-summary.ts:AI complaint summary requires a retrieval timestamp with timezone.]
- Throws `A completed summary cannot also be unavailable.` when both a summary and an unavailability value are present. [ai-complaint-summary.ts:A completed summary cannot also be unavailable.]
- Throws `Invalid complaint summary state.` when `reason` is not one of the six allowed values. [ai-complaint-summary.ts:Invalid complaint summary state.]

### annotation-values.js

- `parseAnnotations` throws `Stored data annotations do not satisfy the intake contract.` [annotation-values.js:Stored data annotations do not satisfy the intake contract.]
- The built-in schema checker throws `Unsupported generated annotation schema.` for a schema form it does not handle. It checks `minLength` against the trimmed string, requires finite numbers, and does not implement `enum`. [annotation-values.js:Unsupported generated annotation schema.]
- `paginateAnnotations` throws `Invalid annotation page.` when the page is not a whole number between 1 and the last page. Page 1 of an empty list is valid. [annotation-values.js:Invalid annotation page.]
- `storedDate` throws `Invalid database date.` for an invalid `Date`. [annotation-values.js:Invalid database date.]
- A field is an internal reference when it is `id` or ends in `_id` and does not start with `source_`. For those fields `annotationDisplay` hides the values; the field name itself is shown as stored. [annotation-values.js:internalReferenceField]
- `annotationDisplay` removes internal-reference keys from the evidence of every entry, whatever the entry's own field is. [annotation-values.js:.filter(([key]) => !internalReferenceField(key))]
- `annotationDisplay` shows the stored message unchanged. [annotation-values.js:message: entry.message]
- `annotationsCsv` quotes every data cell, puts `'` in front of a cell that starts with `=`, `+`, `-` or `@` so a spreadsheet reads it as text, joins lines with CRLF, and fills `replacement_value` only for corrections whose values are shown. [annotation-values.js:annotationsCsv]

### annotation-views.ts

- Filters are ordered with all providers first, then each provider in first-seen order; inside each, the types are all, `warning`, `error`, `correction`. Filters with no entries are still returned. [annotation-views.ts:"correction"]
- When `authorityId` is given there is no per-provider breakdown, and the entries are first narrowed with `authorityAnnotations(entries, authorityId)`. [annotation-views.ts:authorityAnnotations(entries, authorityId)]
- A filter's `parts` is `source/{URL-encoded namespace}`, then `type/{type}`, joined with `/`; each is left out when it is not set. [annotation-views.ts:encodeURIComponent(provider)]
- Each filter has at least one page. Page 1 has no `page/` segment. [annotation-views.ts:page/]
- The page count and `paginateAnnotations` both use `PAGE_SIZE` from `src/lib/pagination`. [annotation-views.ts:PAGE_SIZE]
- `annotationPages` builds the pages once per `authorityId` (once for the whole site when it is not given) and returns the stored result on later calls. It does not compare `entries`: every caller passes the one `loadDataAnnotations()` collection. [annotation-views.ts:annotationPagesByAuthority]

### arrest-beats.ts

- Throws `Invalid arrest beat boundary` for a row without a non-empty `code` and `name`, and `Invalid arrest beat boundary {code}` for a row with a code and without a `Polygon` or `MultiPolygon` geometry with coordinates. [arrest-beats.ts:Invalid arrest beat boundary]
- Throws `Invalid arrest beat count {code}` when a count is below 1 or not a whole number. [arrest-beats.ts:Invalid arrest beat count]
- Throws `Arrest beat boundary has no interior label point` when no interior span is found. [arrest-beats.ts:has no interior label point]
- Beats keep the order of the rows given. The function takes no total: beat counts do not add up to a scope's arrest total. [arrest-beats.ts:beats: rows.map((row) => {]

### arrest-income.ts

- `incomeTable` throws `Invalid income row {index} for arrest scope {scopeId}` when a row lacks a string `label` or a numeric `arrestCount`; `{index}` is the row's position, counted from 0. [arrest-income.ts:Invalid income row]
- It counts nothing, filters nothing, sorts nothing and adds no label. [arrest-income.ts:return row as IncomeRow;]

### arrest-profiles.ts

- Every income row comes from `site_arrest_breakdown` and `household_income_band`. The personnel load passes each scope's rows through `incomeTable`, so a row whose `bucket` is the ID of no `household_income_band` row (a null `label`) fails the load with the named error; it is neither dropped nor given another label. The loader matches nothing by source, months, codes or labels, counts nothing and filters no month. [arrest-profiles.ts:incomeRows: incomeTable(id, incomeRows.get(id) ?? []),]
- There is no row for arrests with no income band (owner, 2026-12-26: "missing data is skipped and an annotation is added") and no Total row; the rows are not checked against the scope's arrest total, because they do not add up to it. The page's Percentage divides a row's `arrest_count` by the scope's `site_arrest_coverage.arrest_count`. `coverage.arrestsWithoutIncomeBand` is the stored count of the scope's arrests with no neighborhood income; the site computes none. [arrest-profiles.ts:arrestsWithoutIncomeBand: row.arrest_without_income_band_count,]
- Each of the two loads runs at most once per process unless it rejects, in which case the next call runs it again; one invalid row fails the load for every person or agency. [arrest-profiles.ts:profilesByPersonnel ??=]
- A scope's beat map comes from its `arrest_beat` rows of `site_arrest_breakdown`, left-joined to `police_beat` on `police_beat.id = bucket`; the site matches no code or name. `beatMapFromRows` throws `Missing police beat for arrest breakdown row {bucket}` when a row names no `police_beat`, sorts the rows by `police_beat.code` with `Intl.Collator("en", { numeric: true })` and calls `buildBeatMap`; an error fails the load. [arrest-profiles.ts:Missing police beat for arrest breakdown row]
- A record has a `beatMap` only when its scope has `arrest_beat` rows: one map for each `agency_personnel` row and one for the agency's own scope. [arrest-profiles.ts:if (beatRows.length === 0) return undefined;]
- The agency load throws `Missing arrest source for agency {agency_id}` when the agency scope has no `source_namespace`: the agency page always shows the map's "Source:" text. [arrest-profiles.ts:Missing arrest source for agency]
- `agency.href` in both loaders is the path of the agency's published `agency` row in `public.page_path`, or `null` when that page is not published. [arrest-profiles.ts:href: row.agency_path,]
- Records for one person are ordered by `first_month`, then `agency_personnel_id`. [arrest-profiles.ts:order by assignment.personnel_id, coverage.first_month,]

### build-payloads.ts

- Every caller receives the same array instance, so a caller that changes the array changes it for all callers. [build-payloads.ts:locationPayloadCache ??=]
- `buildLocationPayloads` throws `Location {path} is missing required {field}.` for a non-state row with no `parent_path`, or an area or place row with no area name or area segment. [build-payloads.ts:is missing required ${field}.]
- `administrativeAreaKindFor` throws `Unsupported county-equivalent label: {name}` for an area whose `display_name` has no supported kind, which fails `loadLocationBuildPayloads`. [administrative-area-kind.ts:Unsupported county-equivalent label:]
- `loadReportSummaryBuildPayloads` and `loadReportPageRoutes` throw `Report {id} is at {level} level, not a place.` [build-payloads.ts:level, not a place.]
- Breadcrumb links in a payload go only to published location pages: `parentPagePath` and `statePagePath` are `null` unless that path is one of the published location rows read. [build-payloads.ts:const publishedOrNull]
- Payload shapes are not otherwise checked at run time. [build-payloads.ts:loadLocationBuildPayloads]

### civic-index.ts

- Throws `Expected a non-empty path segment in {path}.` [civic-index.ts:Expected a non-empty path segment in]
- Throws `Expected state path segment for location {path}.` [civic-index.ts:Expected state path segment for location]
- Throws `Expected children payload array for {level} page at {path}.` in the state and county builders. [civic-index.ts:Expected children payload array for]
- Throws `Expected agencies payload array for {level} page at {path}.` in the place builder. [civic-index.ts:Expected agencies payload array for]
- Breadcrumbs link to the state and the county only through the payload's `statePagePath` and `parentPagePath`; when that page is not published the crumb has no `href`. [civic-index.ts:location.parentPagePath ?? undefined]
- Rows are sorted by `label` with `civicIndexCollator`; jump options follow row order. [civic-index.ts:civicIndexCollator.compare(a.label, b.label)]
- Children and agencies without a `mapPoint` are left off the map but stay in the rows. [civic-index.ts:.filter((child) => child.mapPoint)]
- A stat cell with a count of 0 shows `0` and gets no help link. [civic-index.ts:value: formatMetricValue(reports),]
- A linked reports cell has the action label `View reports →` and a linked civil cases cell `View civil cases →`; the personnel and agencies cells are never linked. [civic-index.ts:View civil cases →]
- The jump cell's `browse` link is the payload's `listPath`, labeled `Browse all {count} {plural} →`; with no `listPath` it is `null`. [civic-index.ts:browse: listPath]
- The agencies cell has the meta `Statewide` for a state and `Countywide` otherwise. [civic-index.ts:Countywide]
- An agency map point has `meta` set to the agency's `address` only when the address is set; with no address the point has no `meta`. [civic-index.ts:...(agency.address ? { meta: agency.address } : {})]
- Every model has `jurisdictionLabel: "Police conduct"`. [civic-index.ts:jurisdictionLabel: "Police conduct"]

### civic-scoped-routes.ts

- Throws `Missing required location payload for path: {path}`. [civic-scoped-routes.ts:Missing required location payload for path:]
- Throws `Expected {level} location payload for {path}, received {level}.` [civic-scoped-routes.ts:received]
- Throws `Malformed {level} path for scoped route params: {path}` unless a county path has two segments and a place path has three. [civic-scoped-routes.ts:path for scoped route params:]
- The topic loaders return an empty list for every kind except `reports` and `civil-cases`. [civic-scoped-routes.ts:hasTopic]
- State params come from the payload's `state` field; county and place params come from path segments. [civic-scoped-routes.ts:params: { category: state.state }]

### civic-topic-records.ts

- Throws `Topic record {id} is missing required {field}.` for a blank case `id`, `title` or `filed_date`, agency `id` or name, or person `id` or name. [civic-topic-records.ts:is missing required ${fieldName}.]
- `rows` holds every case read, with no limit, and `totalCount` is its length. [civic-topic-records.ts:totalCount: civilCases.length]
- A case is in scope when `public.site_civil_case_scope` has a row for it with `scope_path` equal to the page path. The agencies and people listed for a case are all of its `public.site_civil_case_personnel` links and are not limited to the scope. [civic-topic-records.ts:where link.civil_case_id = any($1)]
- A case's agencies are ordered by name then id, and its people by last name, first name, then id. [civic-topic-records.ts:order by link.last_name, link.first_name, link.personnel_id]
- Kinds other than `civil-cases` return empty rows with a label such as `Budget records are not projected for this scope yet.` [civic-topic-records.ts:Budget records are not projected for this scope yet.]
- The empty label for civil cases is `No civil cases are connected to agencies in this scope.` [civic-topic-records.ts:No civil cases are connected to agencies in this scope.]
- The `title` is `Civil Cases`, `Budget`, `Fatal Force Incidents`, `Liability Costs` or `Outcomes by Income`. [civic-topic-records.ts:title: "Civil Cases"]
- A case's `href` is the path of its published `civil_case` row in `public.page_path`, an agency's the path of its published `agency` row, and a person's the path of its published `personnel` row. Each is `null` when that row is not published. [civic-topic-records.ts:href: civilCase.case_path,] [civic-topic-records.ts:href: agency.agency_path,] [civic-topic-records.ts:href: officer.personnel_path,]

### civil-cases.ts

- Throws `Civil case {id} is missing required {field}.` for a blank `id`, `slug`, `path`, `title`, `claims_summary` or `filed_date`. [civil-cases.ts:is missing required ${fieldName}.]
- A `Date` in `filed_date` or `date_terminated` becomes its UTC `YYYY-MM-DD`. [civil-cases.ts:value.toISOString().slice(0, 10)]
- `cause_number`, `court` and `date_terminated` are optional and become `null` when absent. [civil-cases.ts:typeof row.court === "string" ? row.court : null]
- Rows are ordered by `filed_date desc, title asc, cause_number asc`. [civil-cases.ts:order by v.filed_date desc, v.title asc, v.cause_number asc]

### civil-litigation-detail.ts

- Returns `null` when no published `civil_case` page has the path. [civil-litigation-detail.ts:if (!civilCase)]
- Throws `Civil case {id} is missing required claims_summary.` [civil-litigation-detail.ts:is missing required claims_summary.]
- `ai_complaint_summary` and `complaint_summary_unavailability` are validated with the functions in `ai-complaint-summary.ts`, which can throw. [civil-litigation-detail.ts:requireComplaintSummaryUnavailability(]
- Links are ordered by `created_at, id`; people by last name, first name, then id; agencies by name. [civil-litigation-detail.ts:order by created_at, id]
- `coverageLinks` rows also carry `created_at` and `updated_at`, which the type does not declare. [civil-litigation-detail.ts:select id, title, url, created_at, updated_at]

### coverage.ts

- Throws `Incomplete source identity for {id}` when a row has only one of `source_namespace` and `source_id`. [coverage.ts:Incomplete source identity for]
- Throws `Unknown ranked article {id}` when a homepage placement names an article that is not in `public.coverage_links`. [coverage.ts:Unknown ranked article]
- When an article has no occurrence for its own URL, one is built from the article row. [coverage.ts:Database coverage predating source acquisition has metadata on the article row.]
- A relationship gets `needsCorrection: true` only when `correction_reason` is set. [coverage.ts:needsCorrection: true]
- With no homepage window, `ranking` is `undefined` and `home` is empty. [coverage.ts:if (windows.length)]
- Links for an agency or person are sorted by `published_at` descending, then `title`, then source identity; an unknown id returns `[]`. [coverage.ts:sortIdentity(a).localeCompare(sortIdentity(b))]
- `loadReleaseCoverage`, `loadCoverageLinksForAgency`, `loadCoverageLinksForOfficer` and `loadHomepageNews` share one cached load. [coverage.ts:let cached]

### data-annotations.ts

- Throws `Annotation owner requires {field}.` for a blank `id`, `entity_kind`, `entity_id` or `record_label`. [data-annotations.ts:Annotation owner requires]
- Throws `Annotation {id} has more than one page.` when the query returns the same annotation twice. [data-annotations.ts:has more than one page]
- An annotation whose attachment row has no published page of its own keeps `record_url` `null` and its `record_label`; it is listed in the index without a link. [data-annotations.ts:record_url: (row.record_url as string | null) ?? null,]
- Entries are sorted by `source_namespace`, `entity_kind`, `canonical_id`, `field`, `type`, `source_record_id`, `message` in code-unit order. [data-annotations.ts:].join("\u0000")]
- `source_provider` is the annotation's `source_namespace`. [data-annotations.ts:source_provider: annotation.source_namespace]

### federal-agencies.ts

- `loadFederalAgencyDetailBySlug` returns `null` for an unknown slug. [federal-agencies.ts:if (!totals) return null]
- Every federal agency and every child agency of it is included; no personnel count filters the list. A branch's `path` is the `public.site_federal_branch.agency_path` (the published `agency` page row) and is `null`, shown as text, when that page is not published. [federal-agencies.ts:branch.agency_path as path]
- A federal agency's `personnelCount` is `public.site_federal_agency_page.personnel_count`, intake's count of distinct people with an `agency_personnel` row at any of its child agencies. `currentPersonnelCount` is `public.site_federal_agency_count.current_personnel_count` through `public.site_federal_agency_page`, an unlinked subcount shown beside the total. A branch's personnel count is `public.site_agency_count.personnel_count`. [federal-agencies.ts:fp.personnel_count,] [federal-agencies.ts:counts.personnel_count]
- Every federal agency's `path` is the `path` of its published `federal_agency` row in `public.page_path`. [federal-agencies.ts:page.page_type = 'federal_agency']
- A federal agency's `civilCaseCount` is `public.site_federal_agency_page.civil_case_count`. Its `civilCaseIds` are the case ids of `public.site_civil_case_scope` rows with `scope_level = 'federal_agency'` and its path, used only to count each case once in the all-federal totals through `distinctCivilCaseIds`. A branch's report and civil case counts are the `public.site_federal_branch` counts. [federal-agencies.ts:const distinctCivilCaseIds] [federal-agencies.ts:scope.scope_level = 'federal_agency']
- Summaries are sorted by name with `Intl.Collator("en", { sensitivity: "base" })`; branches are ordered by state, place name, then name. [federal-agencies.ts:order by branch.state, branch.place_name, branch.name]
- Values that are not computed show the placeholder `$--`. [federal-agencies.ts:value: "$--"]
- Only `budget` and `liability-costs` are financial topics; they get a two-column table. `outcomes-by-income` has no charts and no metrics. [federal-agencies.ts:kind === "budget" || kind === "liability-costs"]
- `buildFederalCivicIndex` sorts rows with `civicIndexCollator`; the other builders keep input order. [federal-agencies.ts:civicIndexCollator.compare(a.label, b.label)]

### licensing-authority.ts

- `requireStateAuthority` throws `Expected exactly one state licensing authority at {statePath}.` unless there is exactly one row, at that state path (one segment), with the matching `licensing-authority/` page path. [licensing-authority.ts:Expected exactly one state licensing authority at]
- `loadStateAuthorityLink` returns `null` only for zero published authority pages in the state. [licensing-authority.ts:if (!rows.length) return null;]
- `loadStateAuthorityPaths` checks every authority and throws when two share a state path. [licensing-authority.ts:rows.filter((row) => row.statePath === authority.statePath)]
- `loadAuthorityRecords` sorts licenses and actions with `Intl.Collator("en", { sensitivity: "base" })`; `actionDetails` are ordered by action date descending (missing dates last), then id. An unknown id returns three empty lists. [licensing-authority.ts:new Intl.Collator("en", { sensitivity: "base" })]

### licensing.ts

- Throws `Invalid licensing authority state path for {id}.` when a license's authority is not on a one-segment state path. A license with no authority is allowed. [licensing.ts:Invalid licensing authority state path for ${row.authority_id}]
- A license's authority name, abbreviation and website are returned as stored; a license with no authority returns `authority: null`. [licensing.ts:name: row.authority_name!,] [licensing.ts:abbreviation: row.authority_abbreviation,]
- `sortLicenseTimeline(entries)` returns the timeline newest first; entries with no date go last, and entries with the same date are ordered by `license_action.id` in code-unit order. [licensing.ts:export const sortLicenseTimeline]
- Throws `LicenseAction {id} has an action_date that does not parse: {value}` for an action date that is not a date. [licensing.ts:has an action_date that does not parse]
- An unknown person returns empty `licenses` and `timeline`. [licensing.ts:licensesByPersonnel.get(personnelId) || []]
- A person's licenses are ordered by first awarded date descending (missing dates last), then by license type, then by `license.id`. [licensing.ts:order by l.personnel_id, l.first_awarded desc nulls last, al.name, l.id]
- An authority's `href` on a license is the `path` of its published `page_path` row (`entity_kind` `LicensingAuthority`, `page_type` `licensing_authority`), or `null`, and the card then shows the name as text. [licensing.ts:authority_page.path as authority_href]
- The full licensing load is loaded once per process; a rejected load is dropped so the next call loads again. [licensing.ts:let allLicensingPromise] [licensing.ts:allLicensingPromise = null;]

### personnel-education.ts

- The set of people with education rows is loaded once per process, or again after a rejected load; a person not in the set returns `[]` with no query. The file throws nothing. [personnel-education.ts:let educatedPersonnelPromise]

### personnel.ts

- Summaries are sorted by last name, first name, suffix, then `id` with `Intl.Collator("en", { sensitivity: "base" })`. [personnel.ts:const nameCollator]
- `loadPersonnelStaticPaths`, `loadPersonnelTopicStaticPaths` and `loadPersonnelTrainingPageStaticPaths` throw `Personnel page path {path} is malformed.` unless the path is `/personnel/{slug}/`; `loadPersonnelTopicStaticPaths` throws `Personnel topic {topic} is not a known topic.` for a topic other than `reports`, `civil-cases` and `training`. [personnel.ts:is malformed.] [personnel.ts:is not a known topic.]
- `loadPersonnelPage` throws `Personnel {slug} has no published site_personnel_page row.` and `Personnel {slug} not found.` when the `public.personnel` row is missing or has another slug. [personnel.ts:has no published site_personnel_page row.] [personnel.ts:not found.]
- `loadPersonnelTopicPage` throws `Personnel {slug} has no published {topic} row in site_topic_page.`, `Personnel topic route {path} does not match stored site_topic_page path {stored}.` and `Personnel {slug} has no site_personnel_page row.` [personnel.ts:row in site_topic_page.] [personnel.ts:does not match stored site_topic_page path] [personnel.ts:has no site_personnel_page row.]
- Reports are ordered by incident date descending, title, then id; civil cases by filed date descending, title, then cause number. [personnel.ts:order by r.incident_date desc, r.title asc, r.id]

### release-news.ts

- `selectCoverageLink` throws `No preferred occurrence for {url}`. [release-news.ts:No preferred occurrence for]
- `selectCoverageLink` throws `Unknown assignment {id}` when an assignment is not in the `officers` map. [release-news.ts:Unknown assignment]
- The occurrence used is always `article.occurrences[article.preferredUrl]`; its `namespace` and `sourceId` fall back to the article's. [release-news.ts:namespace: occurrence.namespace ?? article.namespace,]
- Output `officers` are sorted by last name, first name, then `assignmentId`. [release-news.ts:a.assignmentId.localeCompare(b.assignmentId)]

### report-archives.ts

- The archives are the rows of `loadReportArchiveRows()` whose `scopeLevel` maps to the scope (`administrative_area` to `county`); the file creates no archive of its own. [report-archives.ts:.filter((archive) => scopeOf[archive.scopeLevel] === scope)]
- `pagePath` is the archive row's `path`, and the date parts are the path segments after `/reports/`. [report-archives.ts:pagePath: archive.path,]
- Each archive's reports are the archive row's `reportPaths`, matched to `ReportSummary.canonicalPath`, in row order. [report-archives.ts:reports.map((report) => [report.canonicalPath, report]),]
- Throws `Report archive {path} lists {reportPath}, which has no report page.` for a report path with no report, and `Report archive {path} lists no reports.` for an archive with no reports. [report-archives.ts:which has no report page.] [report-archives.ts:lists no reports.]
- Route params, the title and the breadcrumbs use the `state`, `administrativeAreaSlug`, `placeSlug`, names and `locationPath` of the archive's first report, which `public.site_report_page` supplies. [report-archives.ts:params: paramsFor(first, scope, parts),]
- The title is `Reports for {location}` with the date parts added when present. [report-archives.ts:Reports for ${locationLabel}]
- Breadcrumbs start at `Home`, then the state, the county (county and place scopes) and the place (place scope). [report-archives.ts:{ label: "Home", href: "/" }]
- Every archive's breadcrumbs include a `Reports` crumb for its scope, so the archive with no date parts ends with a crumb for its own page. A dated archive adds the year and month crumbs above it and leaves out its own, deepest date part. [report-archives.ts:items.push({ label: "Reports", href: reportsPath });]
- A breadcrumb other than `Home` keeps its `href` only when `publishedPaths` holds that path; otherwise it is a label with no link. [report-archives.ts:item.href === "/" || publishedPaths.has(item.href!)]

### reports.ts

- Reports are sorted newest incident date first; when dates are equal or cannot be read, by `id` with `Intl.Collator("en", { sensitivity: "base" })`. The file throws nothing and filters nothing. [reports.ts:return dateB.getTime() - dateA.getTime()]

## Side Effects

- Database reads: every loader file queries Postgres through `withDb`. Most import it from `#src/lib/db.js`. [agencies.ts:#src/lib/db.js]
- `coverage.ts` and `data-annotations.ts` import the same helper by relative path. [coverage.ts:import { withDb } from "../db.js"] [data-annotations.ts:import { withDb } from "../db.js"]
- `collectDataAnnotations` runs one query on the client it is given. [data-annotations.ts:import type { PoolClient } from "pg"]
- No file in this directory writes to the database; every statement is a `select`. [civil-cases.ts:from public.site_civil_case_page v]
- Environment variable `NODE_ENV`: `loadAgencyDetail` caches results only when it is `production`. [agency-detail.ts:process.env.NODE_ENV]
- No other environment variable is read in this directory, and no file uses `import.meta.env`. Database connection settings are read inside `withDb`, outside this directory. [build-payloads.ts:#src/lib/db.js]
- Console output: no file in this directory writes to the console.
- File access: no file reads or writes files at run time. `annotation-values.js` imports `annotation-contract.json` as a JSON module. [annotation-values.js:with { type: "json" }]
- Network: no file makes a network call other than the database connection. `ai-complaint-summary.ts` only parses URLs. [ai-complaint-summary.ts:new URL(value).protocol]
- Process-wide cache in `build-payloads.ts`: location payloads. [build-payloads.ts:locationPayloadCache]
- Process-wide cache in `build-payloads.ts`: report summary payloads. [build-payloads.ts:reportSummaryPayloadCache]
- Process-wide caches in `build-payloads.ts`: report archive rows and published location page paths. [build-payloads.ts:reportArchiveCache] [build-payloads.ts:locationPagePathCache]
- Process-wide caches in `arrest-profiles.ts`: profiles by person and by agency. [arrest-profiles.ts:profilesByAgency]
- Process-wide cache in `coverage.ts`: the full coverage load. [coverage.ts:cached ??= loadCoverage()]
- Process-wide cache in `data-annotations.ts`: the collected annotations. [data-annotations.ts:collected ??= withDb(collectDataAnnotations)]
- Process-wide cache in `annotation-views.ts`: the annotation pages, by authority id. [annotation-views.ts:annotationPagesByAuthority.set(key, pages)]
- Process-wide cache in `licensing.ts`: all licensing. [licensing.ts:let allLicensingPromise]
- Process-wide cache in `personnel-education.ts`: the set of people with education rows. [personnel-education.ts:let educatedPersonnelPromise]
- Process-wide cache in `agency-detail.ts`: agency details by id, in production only. [agency-detail.ts:agencyDetailCache.set]
- These files have no side effects at all: `administrative-area-kind.ts`, `agency-civil-case-rows.ts`, `ai-complaint-summary.ts`, `annotation-values.js`, `arrest-beats.ts`, `civic-index.ts`, `personnel-topic-config.ts`, `release-news.ts`, `report-archives.ts`, `types.ts`. [agency-civil-case-rows.ts:import type { loadAgencyDetail }]

## Verification

Commands are defined in the repository root `package.json`.

- Run: `npm run test:data`. It runs `src/lib/data/assignment-status.test.mjs` (covers `assignment-status.js`), `src/lib/data/administrative-area-kind.test.mjs` (covers `administrative-area-kind.ts`), `src/lib/data/agency-civil-case-rows.test.mjs` (covers `agency-civil-case-rows.ts`), `scripts/report-detail.test.mjs`, `scripts/civil-case-detail.test.mjs` (covers `civil-litigation-detail.ts`), `scripts/release-news.test.mjs` (covers `release-news.ts`), `scripts/refresh-build-projections.test.mjs`, `src/lib/sitemap-lastmod.test.mjs` and `src/lib/data-version.test.mjs`.
- In the same group, `scripts/report-detail.test.mjs` loads `src/lib/report-detail.ts`, which imports no file from this directory.
- Run: `npm test`. It runs every test group. The groups that reference files in this directory are:
  - `test:data`, as above.
  - `test:annotations`: `tests/unit/data-annotations.test.mjs` covers `annotation-values.js`.
  - `test:client`: `scripts/ai-complaint-summary.test.mjs` covers `ai-complaint-summary.ts`.
  - `test:personal-data`: `scripts/scan-personal-data.test.mjs` references `summaries.ts`.
  - `test:e2e`: Playwright specs under `tests/e2e/` reference `agency-detail`, `annotation-values.js`, `arrest-beats`, `arrest-profiles`, `data-annotations`, `licensing`, `licensing-authority` and `personnel-education`.

## Search state filter values

- `search-states.ts` exports `loadSearchStateNames(locationPathIds): Promise<string[]>`: the distinct stored `display_name` values of the `level = 'state'` `public.location_path` rows that are an ancestor of, or the same row as, each given id. It reads `public.location_path` left-joined to `public.site_location_ancestor` (on `ancestor_level = 'state'`) and to the state's `public.location_path` row, once per process; the promise is cached and dropped when it rejects. [search-states.ts:export const loadSearchStateNames] [search-states.ts:left join public.site_location_ancestor ancestor] [search-states.ts:searchStateRowsCache = null;]
- `searchStateNamesFromRows(rows, locationPathIds)` holds the rule with no database access: an id with no row throws `location_path_id {id} is not in public.location_path.`; an id whose row has no state ancestor adds no name; names keep their stored form and first-seen order. [search-states.ts:export const searchStateNamesFromRows] [search-states.ts:is not in public.location_path.]
- No state name comes from a URL, a breadcrumb or `page_path.path`. Each page family supplies the `location_path_id` of its own record:
  - `LocationPagePayload.locationPathId` is `public.site_location_page.location_path_id`. [build-payloads.ts:locationPathId: row.location_path_id,]
  - `ReportSummaryPayload.locationPathId` is the `location_path_id` of the `public.location_path` row whose `path` equals `public.site_report_page.place_path`; a report whose place has no row throws. `loadReportSummaryByPath(path)` returns the summary with that exact `canonicalPath` and throws when there is none. [build-payloads.ts:left join public.location_path place on place.path = r.place_path] [build-payloads.ts:export const loadReportSummaryByPath]
  - `ReportArchiveRow.locationPathId` is the `location_path_id` of the row whose `path` equals the archive's `scope_path` (`public.site_report_archive_page` or `public.site_topic_page`); an archive whose scope has no row throws. [build-payloads.ts:left join public.location_path scope on scope.path = a.scope_path] [build-payloads.ts:left join public.location_path scope on scope.path = t.scope_path]
  - `StateAuthority.locationPathId` is `public.licensing_authority.location_path_id`. [licensing-authority.ts:la.location_path_id as "locationPathId"]
  - `CivilCaseDetail.agencyLocationPathIds` holds the distinct `public.agency.location_path_id` of every agency linked to the case through `public.civil_case_personnel` and `public.agency_personnel`, with no `page_path` join, so an agency with no page still counts. `civil_cases.location_path_id` is not used. [civil-litigation-detail.ts:select distinct agency.location_path_id] [civil-litigation-detail.ts:from public.civil_case_personnel link]
- Tests: `src/lib/data/search-states.test.mjs` (in `npm run test:data`) finds its rows by exact `location_path.path` and covers a state row, a place under a state, ids in two states, a row with no state ancestor, and an id a query confirms is absent. [search-states.test.mjs:an id that is not in location_path throws]
