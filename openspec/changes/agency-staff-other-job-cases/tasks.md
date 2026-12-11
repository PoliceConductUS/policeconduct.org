## 1. Data

- [x] 1.1 Read intake's `public.site_agency_staff_other_civil_case` for the agency in `loadAgencyRows` (`src/lib/data/agency-detail.ts`), then read `public.site_civil_case_personnel` for those cases (one row per case/person/case agency link; the view gives only the case ids, so the people to name are those with a `public.site_assignment` row at this agency), with left joins to the case page; case agency link only when its own `public.page_path` row of page type `agency` is published; add the view to `scripts/validate-schema-contract.mjs`. Check read-only, for one agency, that the view excludes cases linked to any `agency_personnel` row at the agency itself (if not, report it to intake; do not filter in the site)
- [x] 1.2 Group links into one row per case and order them (filed date newest first, then title) in a pure builder in `agency-civil-case-rows.ts`, with unit tests in `agency-civil-case-rows.test.mjs` added to `test:data` (missing joined rows, `slug`, `title` or `filed_date` throw)
- [x] 1.3 Enumerate page 1 of the civil-cases page from `public.site_topic_page` rows with `scope_kind = 'agency'` and `topic = 'civil-cases'` (pass: an agency with only other-jobs cases has a page), and build pages 2+ up to the last page of the longer list
- [x] 1.4 Run each e2e selection query read-only and record counts only; an empty selection stops the work
- [x] 1.6 `src/lib/data/agency-civil-case-rows.ts`: `getPersonnelRef` throws (naming the case and the missing field) instead of returning null; remove `isPersonnelRef` (pass: unit test `buildAgencyCivilCaseRows throws when a linked person has no slug` passes)

## 2. Agency profile page

- [x] 2.1 Add the separate "Cases from staff members' other jobs" block to `[agencySlug]/index.astro` with its own heading, explanation sentence, count and at most 6 rows, hidden at 0, with a "View all" link to `civil-cases/#staff-other-job-cases`; leave the Civil Cases tile and own list unchanged
- [x] 2.2 Follow DESIGN.md tokens and the existing `recent-list` pattern; no inline CSS; 8th-grade copy

## 3. Agency civil-cases page

- [x] 3.1 Render the own table under the H2 "Cases tied to this agency's personnel records" and the second section in new `AgencyStaffOtherJobCases.astro` (anchor `#staff-other-job-cases`) with its own table and count, dates through `formatShortDate`; one shared `Pagination` for both lists with `PAGE_SIZE`; a list with rows but none on page N shows its heading and "No more cases in this list."
- [x] 3.2 Update `civil-cases/index.astro` and `civil-cases/page/[...page].astro` so page N shows page N of each list, params only from `getStaticPaths`, render reloads by params and throws past the last page

## 4. Tests and contracts

- [x] 4.1 e2e: an agency whose staff have other-job cases shows the section with rows and count matching SQL (the oracle reads `site_agency_staff_other_civil_case` for case ids); the own tile count is unchanged; no combined total appears; the heading, explanation and count text contain no verification, accuracy, fault, misconduct or party claim
- [x] 4.2 e2e: a shared case appears once and names every linked staff member
- [x] 4.3 e2e: an agency with only other-jobs cases has a civil-cases page that states "0 civil cases tied to this agency's personnel records.", shows no own-cases table, and lists its other-jobs cases
- [ ] 4.4 Update the EGM.md contracts for every changed directory (including `src/EGM.md`, `src/lib/EGM.md`, `src/components/EGM.md`, `src/lib/data/EGM.md`, and `civil-cases/EGM.md`, whose invariant "A person's cases from other agencies are not listed." is replaced) and run the citation check over every EGM.md that cites a changed file (deferred: the owner updates the EGM.md contracts with an EGM tooling run; not hand-edited in this change)
- [x] 4.5 e2e: the page past the shorter list shows the ended list's heading and "No more cases in this list."; the page past both lists is not built
- [x] 4.6 Edit `AGENTS.md`, the civil-case Agency bullet under "Data + Routing Conventions": append "These cases may appear only in the separate 'Cases from staff members' other jobs' section, with its own count, never summed." (pass: the bullet and `openspec/specs/civil-case-content` after archive say the same thing)
- [x] 4.7 Build the affected pages with `npx astro build` and run `npm run validate:no-inline-css` (pass: exit 0, no inline CSS); do not run `npm run build` or `build:site`
- [x] 4.8 Run `npm run validate` on the final head
