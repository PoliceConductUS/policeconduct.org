## Why

The officer profile loads every recorded course, shows ten at a time, and adds a search and paging only because the list is long. Of 10,840 people with courses, half have 150 or more and the most has 798. The sections are also not in the order the owner wants.

The owner approved this on 2026-12-19: training gets its own paged page, with no search for now.

## What Changes

- Profile sections follow this order: Agencies, Civil Cases, Licenses & certification, License history, Arrests, news coverage.
- The profile shows no courses: courses live only on the "Training" sub-page (owner, 2026-12-22, replacing the five-course preview of 2026-12-19). The search and paging leave the profile.
- New page `/personnel/{slug}/training/`, with later pages at `/personnel/{slug}/training/page/{n}/`, 50 courses a page.

## Impact

- Code: `src/pages/personnel/[slug]/`, `src/components/PersonnelTopicPage.astro`, `src/components/PersonnelEducation.astro`, `src/lib/data/personnel.ts`, `src/lib/data/personnel-education.ts` (paged course loads), `src/lib/data/personnel-topic-config.ts`, `src/lib/metric-vocabulary.ts`, `src/lib/personnel-training.js`.
- Dates: `formatIncidentDate` in `src/lib/format.js` formats incident dates in UTC, used by `src/components/AgencyReportsPage.astro`, `src/components/ReportArchivePage.astro` and the personnel topic page.
- intake: `public.site_topic_page` and `public.page_path` publish the `training` topic for each published person with courses. This change needs that migration first; the build fails without it.
- About 41,500 more pages with the data of 2026-12-19. The owner accepted the growth.
