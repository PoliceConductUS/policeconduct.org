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

On 2026-11-19 intake build and typecheck were blocked by SourceNameToCanonicalIdLedger.readSourceName errors in unchanged cache code and tests. On 2026-12-27 intake `npm run typecheck` passes on the intake branch `owner-list-fixes` (tasks.md section 2).

## Current state

No database reset, migration, deployment, commit, or push was performed.
