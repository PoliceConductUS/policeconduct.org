# Verification

## Scope

Maps are on agency pages and, since tasks.md 3.7 (2026-12-28), on personnel pages: one for each agency assignment whose arrest scope has beat rows. Maps on city, county, state and federal pages are not part of this change.

## Evidence (recorded 2026-11-19, before the 2026-11-22 spec edits and tasks.md section 3)

Results below were recorded against the old JSON contract (`arrest_profile.breakdowns`); they show zero-count boundaries and are replaced by section 4 of tasks.md.

- Irving source tests: 31 passed across five files.
- Real source reacquisition succeeded: 41,211 bookings, 179,916 source charge rows, and 26 patrol boundaries. Database writes were not performed.
- Website focused map/show-neighborhood-income tests: eight passed. Tests cover count reconciliation, missing/duplicate boundaries, concave polygons, holes/multipolygons, permanent labels, non-overlap of three labels at 1280px and 390px, and no-JavaScript count access. Multi-person bookings and the loader are not yet covered; see tasks.md 2.1 and 3.2.
- Full 26-boundary map inspected by eye at 1280px and 390px with synthetic counts; labels did not overlap.
- All 26 label anchors are inside their polygons (winding-number check).
- Website typecheck: zero errors, zero warnings, three existing hints. Scoped ESLint/format/whitespace checks pass.
- OpenSpec: intake 49 items passed; website 26 items passed.

## Limits

The local database had zero agency and personnel arrest profiles on 2026-11-19, so actual personnel/agency page validation awaits tasks.md section 4. On 2026-12-28 the shared local database holds the Irving data and both views are filled (tasks.md section 2).

On 2026-11-19 intake build and typecheck were blocked by SourceNameToCanonicalIdLedger.readSourceName errors in unchanged cache code and tests. On 2026-12-27 intake `npm run typecheck` passed on the branch of intake PR #107, which merged into intake `main` on 2026-12-28 (squash commit 4f9ae605; tasks.md section 2).

## Tasks 3.3, 3.4, 3.6 and the `ArrestBeatMap` lines of 3.5 (2026-12-28)

Approved for building: owner, 2026-12-28: "Approve now" (design.md "Approved on 2026-12-28"). Built on the branch `personnel-section-order` (PR #70) with Node 26.15.1 (`mise.toml`); the installed packages match `package-lock.json` (every version compared), so `npm ci` was not run again.

Tests written first and seen to fail:

- `src/lib/format.test.mjs`: the five `formatMonth` tests failed (the file could not import `formatMonth`).
- `tests/e2e/arrest-beat-map.spec.ts`, "map shows permanent beat names/counts and preserves a no-JavaScript count list": failed on the missing `<h2>` "Arrests by police beat".
- `tests/e2e/agency-arrest-profiles.spec.ts`, "Irving agency page shows a beat map without the deferred full arrest display": failed on the same heading.
- `tests/e2e/arrest-beat-map.spec.ts`, "pages above the Irving agency and the federal index show no beat map" (3.4) passed when written: those pages render no map today, and the test keeps it so. It reads the place, county and state paths from `public.location_path` by following `parent_location_path_id` from the agency's `location_path_id`.

After the change:

- `node --test src/lib/format.test.mjs`: 12 tests, 12 pass. `formatMonth("2020-01")` is "January 2020" and `formatMonth("2026-12")` is "December 2026" with `TZ` unset, `America/Chicago` and `Asia/Tokyo`; `2020-13` and `2020` throw `Cannot format invalid month {value}.`
- `npm run test:e2e -- tests/e2e/arrest-beat-map.spec.ts tests/e2e/agency-arrest-profiles.spec.ts`: 8 tests, 8 pass, none skipped. The render test covers both captions, "Source: Example source." with JavaScript on and off, no "Source:" text without a `source`, "January 2024 to December 2024", "21: 3 arrests", the map box and "Drag or zoom" not visible without JavaScript, and no "Total", "Not mapped" or "patrol beat" in the text or the `aria-label` values. The Irving agency page test covers the `<h2>`, the caption, the source text and the count list on the real page.
- `npm run validate:types`: 0 errors, 0 warnings, 0 hints (399 files). `npm run lint`: exit 0. `npm run test:client`: 68 tests, 68 pass. `npm run test:data`: 52 tests, 52 pass. `npm run scan:personal-data`: 1,667 files, 0 findings.
- `npm run validate:openspec`: 53 passed, 0 failed, no warning. Task 3.6 first made it fail: the `arrest-records` delta of `show-neighborhood-income` carried the scenario titles of the hand-edited spec, and `openspec validate` fails a MODIFIED requirement that omits a title the current spec has. Four titles in that delta were renamed to the restored titles, with no change to a scenario body (recorded in `openspec/changes/show-neighborhood-income/verify.md`).
- 3.6: `diff` of `openspec/specs/arrest-records/spec.md` from `### Requirement: Agency arrest display is deferred` to the end against lines 3-40 of `openspec/changes/archive/2026-11-17-show-imported-agency-arrests/specs/arrest-records/spec.md` is empty.
- `npm run validate:no-inline-css` reads a built `dist` and was not run: no build of this head exists. `src/components/ArrestBeatMap.astro` and the agency page have no `style` attribute; the wrapper uses the `hidden` attribute.

What a visitor sees on the Irving agency page (the loader still reads `public.agency_arrest_profile`):

| Before                                                                                                                | After                                                                                             |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Arrests by patrol beat                                                                                                | Arrests by police beat                                                                            |
| Irving Police Department · 2020-01 to 2026-04 · Agency arrests                                                        | Irving Police Department · January 2020 to April 2026 · Agency arrests                            |
| 41,211 recorded arrests · 12,467 not mapped to a patrol beat                                                          | Removed                                                                                           |
| Count list lines "Beat 21: … arrests", then "Not mapped to a patrol beat: 12,467 arrests" and "Total: 41,211 arrests" | "21: … arrests" for each beat; no line for arrests with no beat and no total line                 |
| Without JavaScript: an empty map box and "Drag or zoom to explore."                                                   | Without JavaScript: neither shows; the source text, the boundary sentence and the count list show |

Full `npm run validate` (run as `caffeinate -dims mise exec -- npm run validate`, with the database read at 127.0.0.1:54322):

- First run, on commit b48a794c: exit 1. `test:e2e` had 318 passed and 2 failed, both in `tests/e2e/prefill.spec.ts` for one personnel page: the test expected an empty `badgeNumber`, and the page's stored `site_personnel_page.headline_badge_number` now holds a value. The test now reads that stored value in its setup query, as it already reads the case and the city (commit 02108d08). `test:infra` and `test:audit` did not run in that run, because the chain stops at the first failure.
- Second run, on commit 02108d08: exit 0, 11 min 34 s. `format:check` pass; `lint` (ESLint and sqlfluff) pass; `validate:types` 0 errors, 0 warnings, 0 hints (399 files); `validate:shell` pass; `validate:schema` pass; `validate:openspec` 53 passed, 0 failed; `scan:personal-data` 1,667 files, 0 findings. Tests, none skipped: `test:contacts` 2, `test:annotations` 19, `test:analytics-config` 20, `test:client` 68, `test:redirects` 145, `test:media` 3, `test:lambda` 81, `test:css` 8, `test:personal-data` 16, `test:data` 52, `test:coverage` 59, `test:e2e` 320 passed, `test:infra` 166, `test:audit` 16.
- Warnings in the second run: 61 dev-server lines "A `getStaticPaths()` route pattern was matched, but no matching static path was found", from the e2e tests that request pages that do not exist (expected; owner, 2026-12-22). No other warning.
- The only commit after 02108d08 changes this file alone.
- CI on PR #70 for 02108d08: 7 checks, 7 pass (Analyze (javascript-typescript), Analyze JavaScript/TypeScript, CodeQL, Scan for personal data, copilot-setup-steps, coverage-javascript, upload-coverage-javascript).

Not built on that head: 3.1, 3.2, 3.7, 3.9, 3.10, 3.11, the other lines of 3.5, and 3.12. Intake PR #107 merged into intake `main` on 2026-12-28 (squash commit 4f9ae605), so only 3.12 still waits on intake (intake task 4.2 of `import-arrest-records`).

## Tasks 3.1, 3.2, 3.5, 3.7, 3.9, 3.10 and 3.11, and section 4 (2026-12-28)

Built after intake PR #107 merged into intake `main` (squash commit 4f9ae605). Branch `personnel-section-order` (PR #70), Node 26.15.1 (`mise.toml`); `npm ls --all` exits 0 against the unchanged `package-lock.json`, so `npm ci` was not run again.

Commits: 11a3fa11 (3.1, 3.2, 3.11 and the **Source line** task of `show-neighborhood-income`), d03e0d8a (3.7, 3.10, the rest of 3.5; 3.9 needs no code).

Not built: 3.12. Intake task 4.2 of `import-arrest-records` is open on intake `main`, so `public.arrest_profile` and `public.agency_arrest_profile` and their kinds still exist, and intake's script would write the same two entries into `src/lib/data/annotation-contract.json`.

Added from the code review of commit f29238bf (not an owner quote): `loadArrestProfilesForAgency` throws `Missing arrest source for agency {agency_id}` when the agency scope has no `source_namespace` (design.md "Build errors"), and `src/lib/format.test.mjs` tests `formatMonth(undefined)`. `BeatMap` has no `total` and no `unmapped`, and nothing in `src` reads either.

Tests written first and seen to fail (first run: 11 failed, 7 passed):

- `tests/e2e/arrest-beat-map.spec.ts`: "beat counts come from the rows", "a beat row with a bad count or boundary fails with a named error", "beat rows whose counts sum to any number do not fail", "beat rows from the view are joined, checked and put in beat-code order", "label anchors stay inside concave boundaries and outside holes" and the render test (the one-argument `buildBeatMap` and `beatMapFromRows` did not exist).
- `tests/e2e/agency-arrest-profiles.spec.ts`: "agency arrest loader uses the agency scope without summing personnel".
- `tests/e2e/personnel-arrest-profiles.spec.ts`: "arrest profile loader retains exact assignment, source and all breakdowns", "arrest section names its stored source with no date, months as month and year", "personnel page displays every recorded arrest row and share" and "every live arrest profile renders exactly its stored breakdowns and buckets".
- For 3.7 and 3.10, after the helper change (the 9 existing tests still passed with the new `compileComponent` and `renderComponent`): "an assignment with beat rows shows its beat map last, under the tables" and "arrests with no beat are counted in a sentence under the map, or alone" failed (no map, no sentence).
- `formatMonth(undefined)` passed when written: the function already rejects a value that is not a string.

One thing the tests found: the map component's own `<script>` element follows its panel inside the assignment's `<article>`, so the sentence is the next element after `<ArrestBeatMap>` (panel, then the component's script, then the `<p>`). The tests ignore `<script>` elements when they check the order.

After the change: `npm run test:e2e -- tests/e2e/personnel-arrest-profiles.spec.ts tests/e2e/arrest-beat-map.spec.ts tests/e2e/agency-arrest-profiles.spec.ts`: 20 tests, 20 pass, none skipped. `npm run validate:types`: 0 errors, 0 warnings, 0 hints (399 files). `npm run lint`: exit 0. `npm run test:client`: 69 tests, 69 pass. `npm run test:data`: 52 tests, 52 pass. `npm run validate:schema`: pass (38 tables). The pass-criteria greps of 3.2 and 3.11 find nothing.

What a visitor sees on an officer page (the page of the Irving officer with 640 arrests):

| Before                                                       | After                                                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| These are recorded arrests linked to this agency assignment. | These are recorded arrests where this officer was the arresting officer.                          |
| Recorded months: 2020-01 to 2026-04                          | Recorded months: January 2020 to April 2026                                                       |
| Source: gov/irvingtx/arrests · Updated {date}                | Source: gov/irvingtx/arrests                                                                      |
| Source wording and unknown groups are kept as recorded.      | Source wording is kept as recorded.                                                               |
| Month table rows "2020-01"                                   | Month table rows "January 2020", in the same order                                                |
| Hour as recorded: one row, "unknown" 640                     | Hour as recorded: 21 rows of recorded hours that sum to 640                                       |
| No beat map                                                  | "Arrests by police beat" (an `<h4>`), the map of 24 beats and its count list, last in the section |
| Nothing about arrests with no beat                           | No police beat is recorded for 165 of this officer's arrests.                                     |

The year, week, day-of-week, charge-level and offense tables hold the same rows and counts as before.

Section 4:

- 4.1: this session was the only writer on the shared database's worktrees, and no deploy or rebuild was running. A dev server of this checkout, started earlier that day, was listening on port 4321; it was left running.
- 4.2: no load was run. The shared local database holds the Irving data loaded from the branch of intake PR #107, every migration of intake `main` is applied, and both views are filled (332 `site_arrest_coverage` rows, 118,048 `site_arrest_breakdown` rows).
- 4.3, read-only queries on 2026-12-28:
  - `select count(*) from police_beat`: 26. The agency scope (`agency_personnel_id is null`) has 26 `arrest_beat` rows that sum to 28,749; beat 52 has 1,549 and beat 23 has 1,577.
  - `site_arrest_coverage`, agency scope: `arrest_count` 41,211, `2020-01` to `2026-04`, `arrest_without_beat_count` 12,464, `source_namespace` `gov/irvingtx/arrests`. All 332 scopes have that `source_namespace`.
  - The `agency_personnel` scope with the most arrests (`order by arrest_count desc`): 640 arrests, `arrest_without_beat_count` 165, 24 `arrest_beat` rows, 21 `hour` rows that sum to 640, 242 `charge_literal` rows; "DRIVING WHILE INTOXI" has `arrest_count` 340, `charge_row_count` 507 and `distinct_charge_record_count` 342.
  - A second scope, chosen by its published personnel page: 218 arrests, `2020-02` to `2026-04`, 59 with no beat, 26 `arrest_beat` rows, 14 `hour` rows that sum to 218.
  - Scopes with arrests and no `arrest_beat` rows (`not exists` on the `arrest_beat` rows): 11; the largest has 6 arrests and `arrest_without_beat_count` 6.
  - No person has more than one arrest scope (`group by personnel_id having count(*) > 1`: 0 rows).
- 4.4: `RECAPTCHA_SITE_KEY=test-site-key caffeinate -dims mise exec -- npm run build` on commit d03e0d8a, clean tree: exit 0, 19 min 47 s, "Built release d03e0d8a…". None of the errors of design.md "Build errors" was thrown. `validate:no-inline-css`: no inline CSS in 224,192 generated HTML files. Warning: `[sentry-vite-plugin] Warning: No auth token provided`, twice; the token exists only for a production release (owner, 2026-12-24; `surface-license-discipline-data` task 7.2).
- 4.5, on the dev server with a script run in Playwright at 1280px and 390px, with JavaScript on and off (8 checks, 8 pass):
  - Irving agency page: the `<h2>` "Arrests by police beat"; "Irving Police Department · January 2020 to April 2026 · Agency arrests"; "Source: gov/irvingtx/arrests. Boundaries are the supplied map snapshot; historical boundary dates were not provided."; 26 map labels and 26 count-list lines, each equal to the agency scope's `arrest_beat` row ("52: 1,549 arrests", "23: 1,577 arrests"); no zero count; no "Total" and no "Not mapped"; the stored annotation "No police beat is recorded for 12464 of this agency's arrests."; no sentence about an officer's arrests. Without JavaScript the map box does not show, and the source text and the count list do.
  - The officer with 640 arrests: the introduction, "640 recorded arrests · Recorded months: January 2020 to April 2026", "Source: gov/irvingtx/arrests", "Source wording is kept as recorded."; one map with the `<h4>` "Arrests by police beat", the caption "Arrests where this officer was the arresting officer", no "Source:" text and 24 beats equal to the scope's rows; the map is after the last count table, and the last element of the assignment is "No police beat is recorded for 165 of this officer's arrests.", visible with the count list closed and without JavaScript; the Month labels read as month and year; the Hour table has 21 rows that sum to 640; "DRIVING WHILE INTOXI" shows 340, 507 and 342 in the three offense tables, and no offense row is a charge code.
  - The officer with 218 arrests (badge 1268 on the page): the same checks with "218 recorded arrests · Recorded months: February 2020 to April 2026", 26 beats, 14 hour rows that sum to 218 and "No police beat is recorded for 59 of this officer's arrests."
  - An officer with 6 arrests and no `arrest_beat` rows: no map, and the last element of the assignment is "No police beat is recorded for 6 of this officer's arrests.", directly after the last count table.
  - No page had horizontal overflow. The browser made no request to another site (the only non-page requests were `blob:` URLs of the dev server's own origin).
  - The built pages of d03e0d8a hold the same text for the officer with 218 arrests (one map, the `<h4>`, the source line, the sentence with 59) and the officer with no beat rows (no map, the sentence with 6).
  - The income table is not built, so the order checked is count tables, then map, then sentence.
- 4.7:
  - `JSON.stringify(data.beats)` for the Irving agency map: 352,008 bytes (26 beats). The largest for one personnel page: 351,954 bytes; every personnel page has one map at most, because no person has two arrest scopes. 320 of the 331 `agency_personnel` scopes have a map.
  - Beat names as stored: 21, 22, 23, 24, 25, 29, 31, 32, 33, 34, 35, 36, 41, 42, 43, 44, 48, 51, 52, 53, 54, 61, 62, 63, 64, 65.
  - `beat_status` rows of the Irving agency scope: `matched` 28,747, `missing_arrest_location` 1,936, `unreliable_geocode` 10,529. There is no `ambiguous_polygon_match` row: no arrest of the agency has that status.
  - The agency's `arrest_beat` rows sum to 28,749; `site_arrest_coverage.arrest_count` is 41,211; the annotation's count is 12,464 (28,747 bookings with a beat, two of them in two beats, and 12,464 with none).

- 4.6 and 4.8, the full `npm run validate` (run as `caffeinate -dims mise exec -- npm run validate`, with the database read at 127.0.0.1:54322) on commit 772bfd92: exit 0, 11 min 7 s. `format:check` pass; `lint` (ESLint and sqlfluff) pass; `validate:types` 0 errors, 0 warnings, 0 hints (399 files); `validate:shell` pass; `validate:schema` pass (38 tables); `validate:openspec` 53 passed, 0 failed; `scan:personal-data` 1,667 files, 0 findings. Tests, none skipped: `test:contacts` 2, `test:annotations` 19, `test:analytics-config` 20, `test:client` 69, `test:redirects` 145, `test:media` 3, `test:lambda` 81, `test:css` 8, `test:personal-data` 16, `test:data` 52, `test:coverage` 59, `test:e2e` 324 passed, `test:infra` 166, `test:audit` 16.
  - In that `test:e2e` run: `tests/e2e/arrest-beat-map.spec.ts` 7 of 7 pass (the 3.4 check that the place, county, state and federal pages have no map among them), `tests/e2e/agency-arrest-profiles.spec.ts` 2 of 2, `tests/e2e/personnel-arrest-profiles.spec.ts` 11 of 11.
  - Warnings: 63 dev-server lines "A `getStaticPaths()` route pattern was matched, but no matching static path was found", from the e2e tests that request pages that do not exist (expected; owner, 2026-12-22). No other warning.
  - The commit after 772bfd92 changes this file and ticks 4.6 and 4.8 in tasks.md; it changes no source file.

## Current state

No database reset, migration or deployment was performed. The database was read only.
