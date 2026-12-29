# Map arrests by police beat

## Why

Visitors need geographic context for arrest beat codes.

## What Changes

Show city-published police beat boundaries (the city's two patrol battalions, coded PD1 and PD2), labeled with beat names and arrest counts, on personnel and agency pages only. Agency maps use the agency's own arrest counts, never sums of personnel counts. A booking counts once in each beat any of its incidents is in, and once in the scope's total (owner, 2026-12-27: "Once in each beat"). An arrest with no beat is in no beat row; it stays in the scope's total, and the agency's annotation gives the number (owner, 2026-12-26: "missing data is skipped and an annotation is added"). The map and its count list show no total line (owner, 2026-12-27: "No total line"). Maps on city, county, state and federal pages are not part of this change.

The only source with beat data today is the Irving, Texas police arrest records (`gov/irvingtx/arrests`).

The data comes from the intake change `import-arrest-records` (owner decisions, 2026-11-22: complete import of the arrest records, tables named for what they are, no new arrest foreign key column). That change drops `arrest_profile` and `agency_arrest_profile` and adds:

- `police_beat`: one row per official beat polygon (`agency_id`, `code`, `name`, `geometry`).
- `arrest_incident.police_beat_id`: the beat that intake places each incident of an arrest in, by its arrest location. One booking can have several incidents (owner, 2026-12-26: "Keep them with each incident").
- The view `site_arrest_coverage`: one row per scope (an agency, or an agency plus one `agency_personnel` row) with `arrest_count`, `first_month` and `last_month`. Its column `arrest_without_beat_count` holds, for every scope, the bookings none of whose incidents has a beat (owner, 2026-12-27: "Intake adds a per-officer count"). Irving agency: 12,464; the `agency_personnel` scope with 640 arrests: 165.
- The view `site_arrest_breakdown`: one row per scope, `dimension` and `bucket`, with `arrest_count`. For the dimension `arrest_beat` the bucket is `police_beat.id`. For the dimension `charge_literal` the bucket is the charge text as stored, with `arrest_count`, `charge_row_count` and `distinct_charge_record_count`.

An `agency_personnel` scope counts the bookings where that person is the arresting officer (`arrest_agency_personnel.role = 'arresting'`). Assisting, transporting and booking roles are not counted.

Intake places each incident in a police beat by its location, including beats the city marks inactive (owner decision Q34, as cited in D3 of the intake repo file `openspec/changes/import-arrest-records/design.md`). A map draws exactly the beats that appear in its scope's `arrest_beat` rows of `site_arrest_breakdown`, each with its `police_beat` boundary. A grouped view has no rows for beats with no arrests, so the site filters nothing. The view has no row for arrests with no beat, and the site adds none. When arrests have no beat, intake records one annotation on the agency with the count (owner decision Q34; owner, 2026-12-25: "One per agency, with a count"), and the agency page shows it as stored through the existing `RecordDataNotes` component. Irving today: "No police beat is recorded for 12464 of this agency's arrests." A personnel map shows the count for its own `agency_personnel` scope, read from `site_arrest_coverage.arrest_without_beat_count`, in the sentence "No police beat is recorded for 165 of this officer's arrests." (the number is the stored count; the sentence shows only when the count is above zero). An assignment that has arrests and none with a beat has no map; its arrest section shows the sentence alone, for example "No police beat is recorded for 6 of this officer's arrests." (owner, 2026-12-28: "Show the sentence alone").

A personnel map shows one `agency_personnel` row's counts (one agency assignment), with the caption "Arrests where this officer was the arresting officer" (owner, 2026-12-27: "Say arresting officer"). Its boundaries come from the `police_beat` rows that the breakdown rows name. The site follows recorded relationships only and never matches records by source, months, names or codes (AGENTS.md "The Site Is A View Of The Database").

## Goals

- Show where recorded arrests fall by police beat on agency and personnel pages.

## Non-Goals

- Maps on city, county, state or federal pages.
- Plotting individual arrest locations.
- Showing any other arrest-record field. The website build reads arrest data only through `site_arrest_coverage`, `site_arrest_breakdown`, `police_beat` and the arrest annotations (intake `import-arrest-records` design D7).

## Alternatives Considered

- Third-party tile basemap: rejected; no external network calls (AGENTS.md "Astro + Data Loading").
- Count list only: rejected; it gives no geographic context. The list stays as the no-JavaScript view.
- Server-rendered static SVG: not chosen; the existing Leaflet dependency already gives zoom and pan.
- One same-origin geometry file per agency: deferred unless the page size recorded in verify.md is a problem.
- Plotting arrest points: not part of this change. Arrest records are public by law, but this change shows counts by beat only. Publishing arrest locations or other record fields needs its own OpenSpec change (intake `import-arrest-records` D7).
- Site matches a personnel profile to an agency profile by source and months: rejected; the site never infers a relationship (AGENTS.md "The Site Is A View Of The Database").
- A foreign key column `arrest_profile.agency_arrest_profile_id`: withdrawn. The owner replaced arrest profiles with arrest records and asked for no new arrest foreign key column (2026-11-22).

## Risks & Mitigations

- Boundary snapshot differs from the arrest period: the map states it is one snapshot with no dates.
- Label crowding: compact labels with connectors; three labels checked at 1280px and 390px; the full Irving map is checked in tasks.md 4.5.
- Page size: boundary size to be measured and recorded in verify.md (tasks.md 4.7).
- Inactive beats: after intake places arrests in inactive beats (tasks.md 2.1), an inactive beat with arrests is drawn with its count, and no beat shows a false zero.
- Overlapping beats: an incident inside both an inactive and an active polygon cannot be placed and has no beat. An arrest with no beat on any incident is in no beat row and is counted in the agency's annotation; tasks.md 4.7 measures how often.
- Beat counts do not add up to the total: a booking in two beats is in both rows, and a booking with no beat is in none. Irving today: 41,211 arrests; the beat rows sum to 28,749 for 28,747 bookings with a beat; 12,464 have no beat. The map and the count list show no total line (owner, 2026-12-27: "No total line"); the agency's annotation gives the number with no beat.
- Bookings with several officers: the agency map uses the agency scope of `site_arrest_coverage` and `site_arrest_breakdown`, which counts every booking of the agency; intake tests cover it (tasks.md 2.1).
- Small personnel counts: counts shown as recorded. A personnel map says how many of that assignment's arrests have no beat, from `site_arrest_coverage.arrest_without_beat_count`. An assignment whose arrests all have no beat has no map, and its arrest section shows the sentence alone (owner, 2026-12-28: "Show the sentence alone"). Irving: 11 of the 331 `agency_personnel` scopes; the largest has 6 arrests.
- Missing or inconsistent data: the site build stops with an error that names the row when a beat count is below 1, when a beat row has no `police_beat` row, or when that row's geometry is not a Polygon or MultiPolygon (tasks.md 3.1, 3.2; design.md "Build errors"). The site does not check that beat counts add up to the total: under the owner's counting rules they do not.

## Impact

Website data loaders, the map component, the personnel arrest section, the Arrests card and the agency page. The website reads the intake views and tables above instead of `arrest_profile` and `agency_arrest_profile`; design.md "Arrest values the pages read" names the source of every value those places render, and tasks.md 3.2 and 3.11 make the change. The tables of charges by offense keep Irving's charge text as their rows and read the `charge_literal` rows of `site_arrest_breakdown` (owner, 2026-12-28: "keep it as text (as it was before) and standardization will happen later"; design.md "Charge tables"); standard charge names and statute links are later work, not in this change. The `data-arrest-profile-id` attribute carries the scope's `agency_personnel_id`, and the sentence about unknown groups becomes "Source wording is kept as recorded." (design.md "Settled by the main session on 2026-12-28"). The map's heading is "Arrests by police beat", the arrest pages show months as month and year, and the map and its sentence come last in an assignment's arrest section, after the income table (design.md "Answered on 2026-12-28", items 7 to 9). No question is open. No new tables, IDs or dependencies in the website.

Ownership: intake owns the arrest tables, views, beat placement and annotations in the intake change `import-arrest-records`. The intake change folder `openspec/changes/map-arrests-by-beat/` held the old JSON boundary contract (`breakdowns.arrest_beat_boundaries`), which `import-arrest-records` replaces (tasks.md 2.2). This folder owns the website maps.

Landing order: `import-arrest-records` must be on intake `main` and loaded into the database `DATABASE_URL` names for the build (tasks.md 5.1) before the website change merges. State on 2026-12-28: the intake work is on intake `main` (intake PR #107, merged on 2026-12-28, squash commit 4f9ae605), and the Irving data is loaded in the shared local database (tasks.md section 2). The site reads the old tables until tasks 3.1, 3.2 and 3.11 are built.

A separate code change already removed the site-side matching (by source and months) from `src/lib/data/arrest-profiles.ts`. Today personnel pages show no beat map; agency maps use the agency's own row. Tasks 3.2, 3.7 and 3.11 move both, and the personnel arrest section, to the new views.

This change's delta modifies only "Agency arrest display is deferred" in `arrest-records`. The delta of `show-neighborhood-income` is the only one that modifies "Personnel profiles preserve current import count units", including the beat-map scenario; task 3.11 here builds the part of that requirement that reads the views, because task 3.2 changes the record. That change no longer uses `arrest_profile.agency_arrest_profile_id` (tasks.md 3.8).
