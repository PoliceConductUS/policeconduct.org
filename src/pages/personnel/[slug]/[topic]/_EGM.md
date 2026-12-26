# Personnel topic page (`src/pages/personnel/[slug]/[topic]`)

## Overview

Astro dynamic page for the routes `/personnel/{slug}/{topic}/`. `getStaticPaths` generates the published topic pages (`reports`, `civil-cases` and `training`) of each published person. `PersonnelTopicPage` (`src/components/PersonnelTopicPage.astro`) renders it: one metric card and the linked reports, civil cases or courses. Only training has later pages, at `../training/page/[...page].astro`. The page has no form and no client script of its own.

## Interface

- Route `/personnel/{slug}/{topic}/`: the base path is the stored `site_topic_page.path`, returned as `topicPath`; page 2 and later add `page/{n}/`. `[../../../../components/PersonnelTopicPage.astro:const basePath = data.topicPath;]`
- `getStaticPaths` calls `loadPersonnelTopicStaticPaths` in `src/lib/data/personnel.ts`, which reads `public.site_topic_page` rows with scope kind `personnel` joined to a published `personnel` page row: topic routes come from intake's `site_topic_page`, which lists only published topic page_path rows (intake migration `20261222000000_site_topic_page_course_count.sql`). The slug comes from the stored `scope_path` and the topic from the row's `topic`; it throws on a malformed path or an unknown topic. `[index.astro:return loadPersonnelTopicStaticPaths();]` `[../../../../lib/data/personnel.ts:is not a known topic.]`
- Each emitted path has the params `slug` and `topic` and no props. `[../../../../lib/data/personnel.ts:return { params: { slug: parts[1], topic } };]`
- Route params are `slug` and `topic`. `[index.astro:const { slug, topic } = Astro.params;]`
- The topic configuration (label, description, metric) comes from `personnelTopics` in `src/lib/data/personnel-topic-config.js`. `[../../../../components/PersonnelTopicPage.astro:const topicConfig = personnelTopics[topicKey];]`
- The render calls `loadPersonnelTopicPage(slug, topic)`, which reloads the topic row by the person's path and topic from `public.site_topic_page`, the person's name from `public.site_personnel_page` and `public.personnel`, and the records of that topic. `[../../../../components/PersonnelTopicPage.astro:const data = await loadPersonnelTopicPage(slug, topicKey);]`
- Linked reports come from `public.site_report_personnel` by the person's path, one row per report, ordered by incident date (newest first), then title; each has `path` from its `published` `public.page_path` row of page type `report`, or null. `[../../../../lib/data/personnel.ts:order by r.incident_date desc, r.title asc, r.id]`
- Linked civil cases come from `public.site_civil_case_scope` with scope level `personnel`, ordered by filed date (newest first), title, then cause number; each has `path` from its `published` `public.page_path` row of page type `civil_case`, or null. `[../../../../lib/data/personnel.ts:and scope.scope_level = 'personnel']`
- The displayed name joins first name and last name only. `[../../../../components/PersonnelTopicPage.astro:const officerName = [data.officer.first_name, data.officer.last_name]]`
- The page heading is the officer name followed by the topic label; on page 2 and up the title and the last breadcrumb add ", Page N". ``[../../../../components/PersonnelTopicPage.astro:const pageTitle = `${officerName} ${topicConfig.label}`;]``
- `PageShell` prop `title` is that heading, the ", Page N" suffix on page 2 and up, then `| PoliceConduct.org`. ``[../../../../components/PersonnelTopicPage.astro:title={`${pageTitle}${pageSuffix} | PoliceConduct.org`}]``
- The metric card spreads `topicConfig.metric`, uses the topic description as its detail, and shows `record_count` of the topic row formatted for `en-US`, (zero shows as `0`). `[../../../../components/PersonnelTopicPage.astro:const countValue = data.recordCount;]`
- `PageShell` (`src/layouts/PageShell.astro`) receives `title`, `description`, `pagePath`, `canonicalUrl`, `searchable`, `breadcrumbs`, `heading` and `lede`. `[../../../../components/PersonnelTopicPage.astro:canonicalUrl={pagePath}]`
- `PageShell` prop `searchable` is `false`. `[../../../../components/PersonnelTopicPage.astro:searchable={false}]`
- `PageShell` prop `breadcrumbs` is Home (`/`), Personnel (`/personnel/`), the officer name, then the current topic label. `[../../../../components/PersonnelTopicPage.astro:{ label: "Home", href: "/" },]`
- The officer name breadcrumb links to `personPath`: the stored path of the person's published `public.page_path` row of page type `personnel`, returned by `loadPersonnelTopicPage`. `[../../../../components/PersonnelTopicPage.astro:{ label: officerName, href: data.personPath },]` `[../../../../lib/data/personnel.ts:personPath: topicPage.person_path as string,]`
- The `actions` slot renders `HelpCollectDataButton` (`src/components/HelpCollectDataButton.astro`) with the props `context` (officer name), `sourcePage` (page path) and `topic` (topic label). `[../../../../components/PersonnelTopicPage.astro:<HelpCollectDataButton]`
- Renders `MetricGrid` (`src/components/MetricGrid.astro`) with the props `metrics` and `columns="four"`. `[../../../../components/PersonnelTopicPage.astro:<MetricGrid metrics={metricCards} columns="four" />]`
- For `reports`, renders `DataPanel` (`src/components/DataPanel.astro`) with a table of report title and incident date. `[../../../../components/PersonnelTopicPage.astro:<th scope="col">Incident Date</th>]`
- A report title is a link to its published path and text when the path is null. `[../../../../components/PersonnelTopicPage.astro:{report.path ? (]`
- Report incident dates are formatted as their UTC day with `formatIncidentDate` from `src/lib/format.js`. `[../../../../components/PersonnelTopicPage.astro:<td>{formatIncidentDate(report.incident_date)}</td>]`
- For `civil-cases`, renders `DataPanel` with a table of case title, filed date and court. `[../../../../components/PersonnelTopicPage.astro:<th scope="col">Filed</th>]`
- A civil case title is a link to its published path and text when the path is null. `[../../../../components/PersonnelTopicPage.astro:{civilCase.path ? (]`
- The civil case court cell is empty when the case has no court. `[../../../../components/PersonnelTopicPage.astro:<td>{civilCase.court || ""}</td>]`
- For `training`, renders `DataPanel` with the page's courses in `PersonnelEducation`, then `Pagination`. A page holds `PAGE_SIZE` courses (`src/lib/pagination.js`); only that page's courses are loaded, and the last page comes from the topic's `record_count`. `[../../../../components/PersonnelTopicPage.astro:offset: (currentPage - 1) * PAGE_SIZE,]`

## Invariants

- The render throws when `slug` or `topic` is missing or when `topic` is not a key of `personnelTopics`. ``[index.astro:throw new Error(`Invalid personnel topic route ${slug || ""}/${topic || ""}`);]``
- The render throws when the person has no published topic row in `public.site_topic_page`. `[../../../../lib/data/personnel.ts:has no published ${topic} row in site_topic_page.]`
- The render throws when the stored `site_topic_page.path` is not the route's path `/personnel/{slug}/{topic}/`. ``[../../../../lib/data/personnel.ts:`Personnel topic route ${routePath} does not match stored site_topic_page path ${topicPage.path}.`,]``
- The render throws when the person's path has no `public.site_personnel_page` row. `[../../../../lib/data/personnel.ts:has no site_personnel_page row.]`
- Route identity is carried only by the `slug` and `topic` params; `getStaticPaths` passes no props. `[../../../../lib/data/personnel.ts:return { params: { slug: parts[1], topic } };]`

## Side Effects

- `getStaticPaths` reads `public.site_topic_page` and `public.page_path` through `withDb`. `[../../../../lib/data/personnel.ts:from public.site_topic_page topic]`
- Each rendered page reads `public.site_topic_page`, `public.page_path`, `public.site_personnel_page`, `public.personnel`, `public.site_report_personnel`, `public.site_civil_case_scope` and, for `training`, `public.personnel_education` through `withDb`. `[../../../../lib/data/personnel.ts:export const loadPersonnelTopicPage]`

## Verification

- Run: `npm run build`
- Run: `npm run test:e2e`
