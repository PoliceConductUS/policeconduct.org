# Verification

## Scope

Maps are wired to agency pages today. Personnel pages get theirs in tasks.md 3.7. Maps on city, county, state and federal pages are not part of this change.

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

## Current state

No database reset, migration or deployment was performed. The database was read only.
