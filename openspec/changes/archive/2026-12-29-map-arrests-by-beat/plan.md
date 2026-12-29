# Arrest beat maps implementation plan

- **Goal:** Named beat maps on personnel and agency pages only.
- **Architecture:** Intake stores arrest records, official beat polygons (`police_beat`) and the count views `site_arrest_coverage` and `site_arrest_breakdown` (intake change `import-arrest-records`). The site reads the agency scope for agency maps and one `agency_personnel` scope per personnel map, joins each `arrest_beat` row to its `police_beat` row by the row's `bucket` (`police_beat.id`), and renders one map component with persistent labels and a count list readable without JavaScript. See `design.md`.
- **Tech Stack:** TypeScript, Astro, existing Leaflet, PostgreSQL.
- **Spec:** specs/arrest-beat-maps/spec.md, specs/arrest-records/spec.md

## Global constraints

The website build reads arrest data only through `site_arrest_coverage`, `site_arrest_breakdown`, `police_beat` and the arrest annotations (intake `import-arrest-records` D7); publishing any other arrest-record field needs its own OpenSpec change. No new dependencies and no fallback values for missing data. The site follows recorded relationships only; no matching by source, months, names or codes, and no new arrest foreign key column. Show the rows the database has: no row for arrests with no beat, no total line (owner, 2026-12-27: "No total line"), and no check that beat counts add up to the scope's total (owner, 2026-12-26: "missing data is skipped and an annotation is added"; owner, 2026-12-27: "Once in each beat"). A personnel map says how many of its scope's arrests have no beat, from `site_arrest_coverage.arrest_without_beat_count` (owner, 2026-12-27: "Intake adds a per-officer count"). An assignment with arrests and none with a beat has no map, and its arrest section shows that sentence alone (owner, 2026-12-28: "Show the sentence alone"). No question is open (design.md "Open questions"). The tables of charges by offense keep Irving's charge text as their rows, read from the `charge_literal` rows of `site_arrest_breakdown` (owner, 2026-12-28: "keep it as text (as it was before) and standardization will happen later"; design.md "Charge tables"); the site shows no charge code, and standard charge names and statute links are later work. Arrest pages show months as month and year (owner, 2026-12-28: "January 2020 everywhere") and say "police beat" (owner, 2026-12-28: "Police beat"). Inside an assignment's arrest section the order is the count tables, the income table and its sentence, then the beat map and its sentence (owner, 2026-12-28: "Tables, income, then map"). Intake PR #107 merged into intake `main` on 2026-12-28 (squash commit 4f9ae605), so no task waits on it; tasks.md 3.12 waits on intake task 4.2 (design.md "What waits on what"). No maps on city, county, state or federal pages. No `data reset` or `supabase db reset` of the shared database without the check in tasks.md 4.1. No basemap: the map draws polygons on a plain background because pages make no calls to other sites.

## Review focus

Missing boundaries; numeric beat names; beat order; the source of every value the arrest section and the Arrests card read (design.md "Arrest values the pages read"); the map's place (last, after the income table) and heading level inside an assignment; the charge tables' rows (charge text as stored, no charge code); months as month and year; the record's `id` (the scope's `agency_personnel_id`); bookings with several officers (only the arresting officer's scope counts); bookings in two beats; arrests with no beat (no row; the agency annotation; the personnel sentence with the stored per-scope count, under a map or alone when there is no map); no total line; the personnel caption; inactive beats with arrests; no-JavaScript/mobile rendering.

## Files

Website (this repository):

- Modify `src/lib/data/arrest-beats.ts`, `src/components/ArrestBeatMap.astro`, `tests/e2e/arrest-beat-map.spec.ts` (created in tasks.md section 1; they exist).
- Modify `src/lib/format.js` and `src/lib/format.test.mjs` (`formatMonth`, tasks.md 3.3) and the `format.js` entries of `src/lib/EGM.md`.
- Modify `src/lib/data/arrest-profiles.ts`, `src/components/PersonnelArrestProfiles.astro`, `src/pages/[category]/[administrativeArea]/[place]/[agencySlug]/index.astro`, `tests/e2e/agency-arrest-profiles.spec.ts`, `tests/e2e/personnel-arrest-profiles.spec.ts`. The two test files are rewritten as tasks.md 3.2 and 3.11 name, line by line; the test helper in the second changes as tasks.md 3.7 names. `src/pages/personnel/[slug]/index.astro` is not modified (tasks.md 3.7 and 3.11): it keeps passing the loaded records, and its Arrests card and its build stop for a person with two arrest scopes stay as they are (design.md "Settled by the main session on 2026-12-28", item 1). Follow-up tasks also modify `src/components/EGM.md`, `src/lib/data/EGM.md`, `src/pages/personnel/[slug]/_EGM.md`, `src/pages/[category]/[administrativeArea]/[place]/[agencySlug]/_EGM.md`, `scripts/validate-schema-contract.mjs`, `scripts/agency-unreached-rows.test.mjs` (its `arrest-profiles` fixture, tasks.md 3.2) and `src/lib/data/annotation-contract.json` (written by intake's script, tasks.md 3.12).
- Modify `openspec/specs/arrest-records/spec.md` (restore, see tasks.md 3.6).

Intake (intake repo, change `import-arrest-records`; see tasks.md section 2): the arrest tables and views, `police_beat`, beat placement in `sources/gov/irvingtx/arrests/enrichment.ts`, the agency annotation, and the view tests. On intake `main` (intake PR #107, merged on 2026-12-28, squash commit 4f9ae605), with the `charge_literal` rows of `site_arrest_breakdown`.

## Tasks

See `tasks.md`.
