# Verification: unify-header-search

## Head

- Branch `personnel-section-order` (PR #70). Validated head: `402d3c5`. Site code last changed in `d9d1b5c`; `402d3c5` changes one test file (`tests/e2e/data-annotations.spec.ts`), and the commits between them change only `openspec/` files. The only later commit records this file, `tasks.md` files and `openspec/changes/publish-from-selected-agencies/verify.md`.
- Runtime: Node 26.15.1 (`mise.toml`). `npm ls --depth=0` reports no missing, invalid or extraneous package.
- Database: the shared local database at `127.0.0.1:54322`, refreshed by each build and test run with `refresh_site_projections` as of 2026-12-23.

## Task 1.1 and 7.1: search index size

Both builds ran `npm run build:site` with a clean worktree, with `RECAPTCHA_SITE_KEY` taken from Terraform outputs as `scripts/build-release.mjs` takes it.

| Build  | Commit    | Pagefind "Indexed N pages" | Filters | `du -sk dist/pagefind` |
| ------ | --------- | -------------------------- | ------- | ---------------------- |
| Before | `5a22819` | 15103                      | 0       | 72132                  |
| After  | `58c0b4a` | 15102                      | 1       | 72164                  |

- The "before" commit is the head of this branch just before this change's first commit (the tasks name `ddl-openspec`, which merged as PR #58; owner ruling 2026-12-22 puts new work in the current leaf).
- `58c0b4a` is `d9d1b5c` plus two `openspec/`-only commits. The validated head `402d3c5` adds one test file change, so the built site is the same.
- One page left the index: `/personnel/`.
- Growth: 32 KB (`du` counts whole kilobytes), about 2.2 bytes for each of the 15102 indexed pages. Recorded, not a merge condition.

## Task 1.2

`openspec/changes/paginate-long-lists/design.md` D5 already names `/federal/{slug}/personnel/` and `CivicAgencyHierarchyPage` (owner Q48), with a design that adds no boolean prop, and its task 10.1 names `src/pages/federal/[slug]/personnel/index.astro` and `src/components/CivicAgencyHierarchyPage.astro` with the pass line that the built `/federal/{slug}/personnel/` HTML has no `data-pagefind-body`. No edit was left to make there. This change's `design.md` Open Question was deleted. `npx openspec validate paginate-long-lists`: valid. No roster route was edited.

## Task 2: no pages about people

- Built `dist/personnel/index.html`: `<main id="main" class="civic-index-page" data-pagefind-ignore="all">`.
- `src/lib/client/site.js` has no `getSearchResultCategory` and sends no `result_category`.

## Task 3.1: state loader

- `npm run test:data`: 52 tests, 52 pass. `src/lib/data/search-states.test.mjs` has five cases: the query shape, a state row, a place under a state (and ids in two states), a row with no state ancestor, and an unknown id.
- The tests were written with the loader and passed on their first run.
- Stored `level` of each top-level `public.location_path` row (`parent_location_path_id is null`): 51 rows, all `state`. They are the 50 states and the District of Columbia (`/dc/`, "District of Columbia"). No territory has a row.
- No `location_path` row lacks a state ancestor (0 of 60399). The "no state ancestor" case therefore uses the loader's own row shape with a null state name, through `searchStateNamesFromRows`; it cannot be picked from stored rows.

## Tasks 3.2 to 3.9: state filter values on built pages

Counted over every HTML file in the "after" build outside `/personnel/`:

| Pages                                                              | Indexed | State filter elements on each page |
| ------------------------------------------------------------------ | ------- | ---------------------------------- |
| State, administrative-area and place pages and their topic pages   | yes     | 1                                  |
| County, place and agency list pages, with their `page/{n}/` pages  | yes     | 1                                  |
| Agency pages and agency topic pages, with their `page/{n}/` pages  | yes     | 1                                  |
| Report pages (3) and report watch pages (7)                        | yes     | 1                                  |
| Report list pages (23 dated, 7 `reports/`)                         | yes     | 1                                  |
| Licensing-authority pages (3)                                      | yes     | 1                                  |
| Licensing-authority data-annotation pages (36)                     | no      | 0                                  |
| Civil-case pages (2707) and the civil-case watch page (1)          | yes     | 1                                  |
| Federal pages (95)                                                 | yes     | 0                                  |
| `/civil-cases/` list pages, forms, news, about, legal, other pages | yes     | 0                                  |

- Total under the 51 state paths: 12184 HTML files; every indexed one has exactly one state element. The value is the stored state name, for example `data-pagefind-filter="state:Texas"` on `/tx/`.
- Seven of the 51 states have built pages, so the index lists seven states and the State control offers seven.
- `npm run validate:no-inline-css` (in the build): no inline CSS in 224188 HTML files.
- Route files of 3.3, 3.4 (topic routes) and 3.6 needed less than the task lists: the location id travels in the model or `data` object each route already passes (`CivicIndexModel.locationPathId`, the agency detail `locationPathId`). The three report-list routes pass the new `locationPathId` prop.
- 3.5: the report page loads its summary row by the exact route path (`loadReportSummaryByPath`) to read `locationPathId`.
- 3.7: the data-annotations page passes the id too, but it is `searchable={false}`, so it renders no state element.
- 3.8: no stored case is linked to agencies in two states (0 cases), and no stored case is linked to an agency without a published page (0 cases). Neither pass line can be seen in built pages. What holds: the query has no `page_path` join and does not read `civil_cases` (`scripts/civil-case-detail.test.mjs` asserts both and that every id returned is carried), and `loadSearchStateNames` returns two names for ids in two states (`search-states.test.mjs`).

## Task 3.10: every file that renders `PageShell`

Passes ids:

| File                                                                                                 | Id passed                                                                   |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `src/components/CivicIndexPage.astro`                                                                | `model.locationPathId` (none for the federal index)                         |
| `src/components/CivicScopedOverviewPage.astro` (also through `CivicScopedIndexPage.astro`)           | `model.locationPathId`                                                      |
| `src/components/CivicChildIndexPage.astro`                                                           | `model.locationPathId`                                                      |
| `src/components/AgencyTopicPage.astro` (also through `AgencyCivilCasesPage` and `AgencyReportsPage`) | `data.locationPathId`: the agency's `location_path_id`                      |
| `src/pages/[category]/[administrativeArea]/[place]/[agencySlug]/index.astro`                         | `data.locationPathId`                                                       |
| `src/pages/[category]/[administrativeArea]/[place]/reports/[year]/[month]/[day]/[slug]/index.astro`  | the report summary's `locationPathId`                                       |
| `src/components/WatchPage.astro`                                                                     | its parent's ids: the report's id, or the case's linked agencies' ids       |
| `src/components/ReportArchivePage.astro`                                                             | `locationPathId`: the archive's scope location                              |
| `src/pages/[category]/licensing-authority/index.astro`                                               | `authority.locationPathId`                                                  |
| `src/pages/[category]/licensing-authority/data-annotations/[...parts].astro`                         | `authority.locationPathId` (page is not searchable, so nothing is rendered) |
| `src/pages/civil-cases/[slug]/index.astro`                                                           | `data.agencyLocationPathIds`: every linked agency's `location_path_id`      |

Passes none:

| Files                                                                                                                                                                                                                                  | Reason                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `src/components/CivicAgencyHierarchyPage.astro`                                                                                                                                                                                        | Federal agency pages have no state (Q46)      |
| `src/components/PersonnelTopicPage.astro`, `src/pages/personnel/[slug]/index.astro`, `src/pages/personnel/index.astro`                                                                                                                 | Pages about people; not searchable            |
| `src/pages/data-annotations/[...parts].astro`                                                                                                                                                                                          | Not searchable                                |
| `src/pages/civil-cases/index.astro`, `src/pages/civil-cases/page/[...page].astro`                                                                                                                                                      | The list of every case has no location record |
| `src/pages/404.astro`, `src/pages/find-records/index.astro`, `src/pages/status/index.astro`, `src/pages/verify/index.astro`, `src/pages/donate/index.astro`, `src/pages/volunteer/index.astro`                                         | Site pages with no location record            |
| `src/pages/about/index.astro`, `about/board`, `about/contact`, `about/financial-reports`, `data-and-methods`, `frequently-asked-questions`, `help-center`, `help-center/court-documents`                                               | Site pages with no location record            |
| `src/pages/legal-notice/index.astro` and the ten notices under it (`acceptable-use`, `comment-policy`, `community-guidelines`, `cookie`, `data-subject-access-request`, `disclaimer`, `eula`, `privacy`, `refund`, `terms-of-service`) | Site pages with no location record            |
| `src/pages/news/index.astro`, `src/pages/news/page/[...page].astro` and the four articles under `src/pages/news/`                                                                                                                      | News has no location record                   |
| `src/pages/partner/index.astro`, `partner/academic`, `partner/law-firm`, `partner/media`, `partner/nonprofit`                                                                                                                          | Site pages with no location record            |
| `src/pages/agency/new`, `agency/suggest-edit`, `civil-cases/new`, `civil-cases/suggest-edit`, `personnel/new`, `personnel/suggest-edit`, `report/new` (`index.astro` each)                                                             | Forms                                         |

The list is every `.astro` file that `grep -rl PageShell src` returns (61 files). The other matches are `EGM.md` contracts and a comment in `src/styles/civic-ledger.css`.

## Tasks 3.11 and 6.3: `scripts/validate-search-filters.mjs`

- On the "before" build (no `searchable={false}` on `/personnel/`, no state values): exit 1 with 14857 failures: `dist/personnel/index.html` (the page 2.1 removes), 12148 indexed pages under a state path and 2708 civil-case pages.
- On the "after" build, inside `npm run build:site`: `Search filters valid: 208830 pages about people are not indexed; 12184 pages under 51 states and 2708 civil-case pages checked.` Exit 0.
- With the state element removed from the built `dist/tx/index.html` (then restored): exit 1, `dist/tx/index.html: an indexed page under /tx/ has no search state filter value`. This was done on the built file, not by rebuilding with the prop removed from a caller.

## Task 4: masthead State control

- 4.1 and 4.2: covered by `tests/e2e/site-search.spec.ts` (below), including the control's place at 1280 and 390 pixels wide: after the input on one row on desktop, below it on mobile, and the results panel below both.
- 4.3: `site.js` adds no class (it adds `<option>` elements and removes `hidden`), so `scripts/purge-built-css.mjs` needed no safelist entry. In the "after" build the purged CSS keeps `.masthead-search-state`, its `[hidden]` rule, `.masthead-search-state-label` and `.masthead-search-state-select`. `Critical CSS validation passed: 33 design tokens + 4 component selectors present in 21 CSS file(s)`. `npm run test:css`: 8 pass.
- `site.js` already started loading Pagefind on input focus; that listener is unchanged.

## Task 6: tests

- 6.1 `tests/e2e/site-search.spec.ts`: 15 tests. The index is built with `createIndex` from five pages chosen by database query when the tests start (a Texas agency, an agency outside Texas, a federal agency, a civil case linked to a Texas agency, a person profile) and served at `/pagefind/`. No row id or name is in the spec.
  - Different from the task text: the pages are fetched as the development server renders them, not copied from `dist/`. `npm run test:e2e` runs against a development server and `npm run validate` builds no `dist/` (README, "End-to-End Form Tests"), so a `dist/` copy would not exist in the validate run.
  - Cases (1) to (9) of the task are present, plus: the State options are the index's states in sorted order; an index module with no `filters` function keeps the control hidden and still searches; the control's place on desktop and mobile.
  - The masthead code was written before these tests, so they passed on their first run, except the failed-load test, whose first version waited for a browser event that never fired and was rewritten.
- 6.2 `tests/e2e/analytics.spec.mjs`: the masthead classification tests are deleted; fixtures are agency URLs; the masthead, with and without a state, and the finder assert the payloads of design D4; a state change after a settled search sends exactly one new `search_results`; the same term and state again sends none; no command contains the query text. The finder assertions failed before `src/pages/find-records/index.astro` changed (`result_count` missing) and pass after.
- Status text: `data-site-search-status` now reports the total number of matches for every masthead search, not the number of options shown (at most 8), so the announced count equals `result_count`.

## Task 7.2: `npm run validate`

Run as one command on `402d3c5` with a clean worktree. Exit code 0.

| Stage                          | Result                                   |
| ------------------------------ | ---------------------------------------- |
| `format:check`                 | pass                                     |
| `lint` (eslint, sqlfluff)      | pass, no findings                        |
| `validate:types` (astro check) | 395 files, 0 errors, 0 warnings, 0 hints |
| `validate:shell`               | pass                                     |
| `validate:schema`              | pass, 37 public tables                   |
| `validate:openspec`            | 53 passed, 0 failed                      |
| `scan:personal-data`           | 1662 files, 0 findings                   |
| `test`                         | pass; counts below                       |

| Suite                 | Tests | Pass | Fail | Skipped |
| --------------------- | ----- | ---- | ---- | ------- |
| test:contacts         | 2     | 2    | 0    | 0       |
| test:annotations      | 19    | 19   | 0    | 0       |
| test:analytics-config | 20    | 20   | 0    | 0       |
| test:client           | 63    | 63   | 0    | 0       |
| test:redirects        | 141   | 141  | 0    | 0       |
| test:media            | 3     | 3    | 0    | 0       |
| test:lambda           | 81    | 81   | 0    | 0       |
| test:css              | 8     | 8    | 0    | 0       |
| test:personal-data    | 16    | 16   | 0    | 0       |
| test:data             | 52    | 52   | 0    | 0       |
| test:coverage         | 59    | 59   | 0    | 0       |
| test:e2e (Playwright) | 319   | 319  | 0    | 0       |
| test:infra            | 166   | 166  | 0    | 0       |
| test:audit            | 16    | 16   | 0    | 0       |

Skips: none. Every suite reports 0 skipped and 0 todo, and Playwright reports no skipped or flaky test.

Warnings and dispositions:

- The development-server output of the Playwright run carries 63 `getStaticPaths()` "no matching static path" router warnings. Each comes from a test that requests a URL that must return 404. Expected (owner ruling 2026-12-22).
- The same output carries two `console.error` lines from the contact-form tests that mock a failed submission and a failed confirmation email. Intended by those tests.
- No other warning, deprecation notice or hint is in the output.

Failures found and fixed on the way:

- The first full run, on `91712e9`, exited 1: 318 passed, 1 failed. `tests/e2e/data-annotations.spec.ts` "shared chrome renders without any record-annotation dependency" compiles `PageShell.astro` with a one-slot stand-in for every other `#src/` module, and the stand-in has no `loadSearchStateNames` export. `402d3c5` gives that test `scripts/search-states-fixture.mjs`, as `scripts/public-claims.test.mjs` and `scripts/agency-unreached-rows.test.mjs` use it. The second full run is the one recorded above.
- `scripts/public-claims.test.mjs` and `scripts/agency-unreached-rows.test.mjs` render agency pages with no database. They now alias `#src/lib/data/search-states.js` to that fixture, pass a fixture `locationPathId`, and one asserts that the page carries exactly one `state:Example State` filter element.

## Browser check against the built site

The validate run's search tests use an index built inside the test. In addition, the "after" build's `dist/` was served on a loopback port and driven in Chromium, with every request to another host blocked:

- The State control is hidden until the search input is used, then lists "All states" and the seven states in the index.
- The query "police department": 9,155 results with "All states"; 6,422 with Texas, all eight shown options under `/tx/`; 1,621 with Minnesota, all eight shown options under `/mn/`.
- The query "personnel directory": no results, and no option under `/personnel/`.

## Search tests on the built and served site

Record of 2026-12-24. The owner decided that day how the built site gets tested: "Check after each build". `npm run test:search:built` (`scripts/test-built-search.mjs`) serves the existing `dist/` on a free loopback port and runs `tests/built-site/site-search.spec.ts` against the `dist/pagefind` index of that build. No test answers a `/pagefind/` request itself, and every request to another host is aborted. `scripts/deploy.sh` runs it after the build and before the upload. It is not part of `npm run validate`.

- Failing first, before the tests could pass:
  - A site directory with `index.html` and `about/index.html` and no `pagefind/` folder (a scratch directory; the real `dist/` was not changed): exit 1, "missing pagefind/pagefind.js, pagefind/pagefind-entry.json", and no server or browser started.
  - A site directory with a `pagefind/pagefind.js` that finds nothing: exit 1; the first test stopped with "is not in the built site. Build again." for the Texas agency page, and the other 10 did not run.
  - `scripts/deploy-release-guard.test.mjs` before its expectations named the new step: 8 of 26 tests failed, each because `deploy.sh` now calls `npm run test:search:built`. After: 30 pass, with four new tests (preview and prod, with and without `--skip-build`) that a failing search run stops the deploy before the redirect set and the upload.
- Passing run on the built head: commit `408a75b384ed91fff81378c41817f2a951ce05b5`, branch `personnel-section-order` (PR #70), clean tree. `RECAPTCHA_SITE_KEY=test-site-key mise exec -- npm run build` exited 0 in 22 min 22 s ("Built release 408a75b3..."; Pagefind "Indexed 15102 pages", 1 filter); `.release/id` holds that commit. `mise exec -- npm run test:search:built`: exit 0, 11 passed, 0 failed, 0 skipped, 12.3 s.
- What the 11 tests assert on the full index (pages chosen by the database queries of `tests/e2e/helpers/search-index.ts`; no row id or name is in the spec):
  - The State control is hidden until the input is used, then lists "All states" first and the index's states in sorted order, Texas among them.
  - Typing the Texas agency's name lists its page; the status line gives the total; at most eight options are listed; choosing the option opens the page. (Case 2 with the next test.)
  - With "All states", the Texas agency and the agency outside Texas are both found.
  - Query "Police Department": Tab moves from the input to the State control; with Texas chosen the total drops, the status line still gives the total, and every listed page's built HTML carries `data-pagefind-filter="state:Texas"`. (Case 7.)
  - With Texas chosen: the agency outside Texas is gone (case 1); the Texas agency is found; the federal agency page is gone (case 3); the civil case linked to a Texas agency is found (case 4).
  - For five people, a search for the person's name lists no page under `/personnel/`. (Case 5. On the full index a name can match other pages, so the test asserts the absence of person pages, not "No results".)
  - `search_results` events for a search with "All states" and with Texas carry `search_source`, `search_state` and `result_count`, and no analytics command holds the query text. Analytics runs only on the production hosts, so this test opens the served build under `https://policeconduct.org`; each request to that origin is passed unchanged to the local server.
  - Without JavaScript the State control is hidden and submitting the form lands on `/find-records/?q=`. (Case 8.)
- Cases 6 and 9 are tested on the development server only (`tests/e2e/site-search.spec.ts`, unchanged, 15 tests). Case 6 needs a query that matches no Texas page, which the test index built inside that spec gives and the full index does not promise. Case 9 needs a Pagefind module that fails to load.

## Not verified

- CI status of the final head: read it on PR #70.
- A civil case linked to agencies in two states, and a civil case linked to an agency with no published page: no stored case has either shape (see task 3.8 above).
- No Google Analytics property was read; the event payloads are asserted from the commands the page sends.
