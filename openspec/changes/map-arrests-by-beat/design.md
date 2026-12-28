# Design: arrest beat maps

## Aligned on 2026-12-27

This design, with proposal.md, plan.md, tasks.md and the specs, was rewritten to match what intake built (intake change `import-arrest-records`, design D1 and D4) and the owner's rulings. Owner standing rule, 2026-12-23: design or task text that contradicts the current architecture or recorded decisions is rewritten to match. No feature was added.

- Removed the row for arrests with no beat (the "not-mapped count") from the data, the panel, the count list, the build check and the tests. Owner, 2026-12-26: "missing data is skipped and an annotation is added". `site_arrest_breakdown` has no row for a missing value, and the site adds none. The page shows the beat rows the database has and the agency's annotation.
- Removed the check that beat counts add up to the scope's total. Owner, 2026-12-27, asked how booking 2601508 (one incident in beat 52, one in beat 23) is counted: "Once in each beat". A booking counts once in each beat any of its incidents has and once in the scope's total, so beat rows can sum to more than the total, and bookings with no beat make them sum to less.
- Names now match the views: the dimension is `arrest_beat`, its `bucket` is `police_beat.id`, the count is `arrest_count`, and the beat is recorded on `arrest_incident.police_beat_id` (not `arrest.police_beat_id`).
- An `agency_personnel` scope counts `arresting` links only (intake migration `20261227000000_arrest_officer_roles.sql`).
- The annotation message is the text stored on the annotation. `data_annotation_message` does not exist (intake `supply-site-display-data` task 4.1 is open), and this change does not wait for it.
- The gates in tasks.md section 2 state what intake has built and what is still missing.
- What the removed row left undefined was asked of the owner on 2026-12-27 and 2026-12-28. The answers are under "Answered on 2026-12-27" and "Answered on 2026-12-28" below.

## Data

All map data comes from the intake change `import-arrest-records`:

- `site_arrest_coverage`: one row for each scope (an agency, or an agency plus one `agency_personnel` row; key `(agency_id, agency_personnel_id)`, with `agency_personnel_id` null on the agency's row), with `first_month`, `last_month` and `arrest_count` (distinct bookings). An `agency_personnel` row counts the bookings linked to it with the role `arresting` only.
- `site_arrest_breakdown`, rows with `dimension = 'arrest_beat'`: one row per beat with arrests in that scope (key `(agency_id, agency_personnel_id, dimension, bucket)`), with `arrest_count`. The `bucket` is the `police_beat.id` of the beat. There is no row for arrests with no beat.
- `police_beat`: the boundary (`code`, `name`, `geometry`) of the beat each row names. The site joins `police_beat.id` to the row's `bucket` and matches no code or name. The beat itself is recorded on `arrest_incident.police_beat_id`, one for each incident of a booking.
- The annotation `arrest_without_beat` on the agency, with its count and its stored message (`data_annotation.message`, read through `site_annotation` by `src/lib/data/data-annotations.ts`). Irving today: "No police beat is recorded for 12464 of this agency's arrests." `data_annotation_message` (intake `supply-site-display-data`) does not exist yet; this change reads the message stored on the annotation and does not wait for it.
- `site_arrest_coverage.source_namespace` (text, every scope): the one source namespace of the scope's bookings. Built on the intake branch `owner-list-fixes` (intake PR #107, commit cb13afce, not merged). For every Irving scope it is `gov/irvingtx/arrests` (332 scopes: the agency and 331 `agency_personnel` rows; the view's query was run read-only on the shared local database on 2026-12-28). The refresh fails loudly when a scope's arrests have more than one source namespace. The agency page reads the agency scope's value for the map's "Source:" text (owner, 2026-12-28: "Keep the source").
- `site_arrest_coverage.arrest_without_beat_count`, one value for every scope: the scope's bookings none of whose incidents has a beat (owner, 2026-12-27: "Intake adds a per-officer count"). Built on the intake branch `owner-list-fixes` (intake PR #107, not merged). A personnel page reads its own scope's value. Irving agency scope: 12,464, the same number as the annotation. The Irving `agency_personnel` scope with the most arrests has 640; 475 have a beat and 165 do not.

## How bookings are counted

- A booking counts once in each beat that any of its incidents is in, and once in the scope's `arrest_count`. Owner, 2026-12-27, asked how booking 2601508 (one incident in beat 52, one in beat 23) is counted: "Once in each beat".
- A booking with no beat on any incident is in no beat row. Owner, 2026-12-26: "missing data is skipped and an annotation is added".
- So the beat rows of a scope do not add up to its `arrest_count`. Irving today: 41,211 arrests; beat rows sum to 28,749 for 28,747 bookings with a beat (two bookings are each in two beats); 12,464 arrests have no beat.
- The site computes no missing-data row and no total of its own. It shows the rows and values the database has.
- The map and the count list show no total line (owner, 2026-12-27: "No total line"). The list shows each beat and its count.

The site reads no other arrest-record field (intake `import-arrest-records` D7).

## Interior label point

Each beat label sits on a point inside its polygon, not on the bounding-box center. `src/lib/data/arrest-beats.ts` scans the polygon with horizontal lines and picks the middle of the widest interior span. Holes are excluded from the span. For a MultiPolygon, the widest span across all parts wins. This keeps the label inside concave beats and beats with holes.

## Label placement

`src/components/ArrestBeatMap.astro` draws compact labels (beat name · count). When a label would overlap another, the script searches nearby spots for a free one and draws a connector line from the label to its anchor. When no free spot is found, a label stays on its anchor and may overlap. Placement reruns on zoom, move and resize.

## Which beats are drawn

After tasks 2.1, 3.1 and 3.2: the map draws exactly the beats in its scope's `arrest_beat` rows of `site_arrest_breakdown`, each with its `police_beat` boundary (owner decision Q34). A grouped view has no row for a beat with no arrests, so the site filters nothing (AGENTS.md "The Site Is A View Of The Database"). Intake places incidents in beats by location, including beats the city marks inactive, so an inactive beat with arrests is drawn with its count. Arrests with no beat are in no row, and the map and the count list show no row for them. Intake records one annotation on the agency with the count (owner decision Q34), which the agency page shows as stored through `RecordDataNotes`.

## Text a visitor sees

For the owner to read. Each line is fixed page copy except where it says stored.

| Where                                                 | Text                                                           | From                                                                                                                                                                              |
| ----------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agency map caption                                    | Agency arrests                                                 | Page copy (unchanged)                                                                                                                                                             |
| Personnel map caption, old                            | Recorded arrests linked to this agency assignment              | Replaced                                                                                                                                                                          |
| Personnel map caption, new                            | Arrests where this officer was the arresting officer           | Page copy (owner, 2026-12-27: "Say arresting officer")                                                                                                                            |
| Agency map, source text                               | Source: gov/irvingtx/arrests.                                  | "Source: " and the full stop are page copy; the rest is the agency scope's stored `site_arrest_coverage.source_namespace`, shown as stored (owner, 2026-12-28: "Keep the source") |
| Agency page, arrests with no beat                     | No police beat is recorded for 12464 of this agency's arrests. | Stored annotation message, shown as stored                                                                                                                                        |
| Personnel map, arrests with no beat                   | No police beat is recorded for 165 of this officer's arrests.  | Page copy; the number is the stored `site_arrest_coverage.arrest_without_beat_count`                                                                                              |
| Personnel arrest section of an assignment with no map | No police beat is recorded for 6 of this officer's arrests.    | The same page copy and stored count, shown alone (owner, 2026-12-28: "Show the sentence alone")                                                                                   |

- The personnel sentence sits under the map's count list, visible with JavaScript on and off. It shows only when the stored count is above zero.
- An assignment that has arrests and no `arrest_beat` rows has no map. Its arrest section shows the same sentence alone, with the same stored count (owner, 2026-12-28: "Show the sentence alone").
- The number is shown the way the page shows its other counts (`toLocaleString("en-US")`). The site does not compute it.
- Neither the map nor the count list has a total line.
- The agency map's source text shows the stored text as it is (`gov/irvingtx/arrests`). A reader-facing source name is not stored and was not asked for.
- The source text sits in the visible paragraph, before the boundary sentence: "Source: gov/irvingtx/arrests. Boundaries are the supplied map snapshot; historical boundary dates were not provided." It shows with JavaScript on and off.
- The personnel map shows no source text. The arrest section of a personnel page names its source in its own line (change `show-neighborhood-income`, **Source line**).

## Personnel map scope

A personnel map shows the counts of one `agency_personnel` row from the personnel scope of `site_arrest_coverage` and `site_arrest_breakdown`. Its boundaries are the `police_beat` rows that those beat rows name. Intake links each arrest to its officers through `arrest_agency_personnel`, and the views count the links with the role `arresting`; the site does not match records by source, months, names or codes.

## Boundary snapshot

The boundaries are one supplied snapshot with no dates, and the map says so. There is no basemap: polygons are drawn on a plain background because pages make no calls to other sites.

## Answered on 2026-12-27

The owner answered each question on its own card.

1. Asked: "Beat map page for an agency: should the list of arrests by beat show a total line? For Irving the beat rows add up to 28,749 (two bookings count in two beats), the agency has 41,211 arrests in all, and 12,464 of those have no beat recorded." Owner, 2026-12-27: "No total line". The list shows each beat and its count. The annotation below says "No police beat is recorded for 12464 of this agency's arrests."
2. Asked: "Beat map on an officer's page: some of an officer's arrests have no beat. Example: the Irving officer with the most arrests has 640; 475 have a beat and 165 do not. Today the database has the no-beat count only for the whole agency (12,464), not per officer. What should the officer's beat map show about the arrests with no beat?" Owner, 2026-12-27: "Intake adds a per-officer count". Intake stores how many of each scope's arrests have no beat, and the personnel map shows its scope's count: "No police beat is recorded for 165 of this officer's arrests."
3. Asked: "Caption on the officer's beat map. The design's caption is: 'Recorded arrests linked to this agency assignment'. The counts on an officer's page now include only arrests where the officer was the arresting officer, not ones where they assisted, transported or booked. Keep the caption or say arresting officer?" Owner, 2026-12-27: "Say arresting officer". The caption is "Arrests where this officer was the arresting officer".

## Answered on 2026-12-28

1. Asked: "An officer has arrests but none of them has a beat (11 of 331 Irving officers; the largest has 6 arrests). There is no beat map to draw. What should the officer's page show in that case? The same answer would apply to an officer whose arrests have no neighborhood income." Owner, 2026-12-28: "Show the sentence alone". The page shows no map, and the assignment's arrest section shows "No police beat is recorded for 6 of this officer's arrests." The number is the scope's stored `site_arrest_coverage.arrest_without_beat_count`.
2. Asked: "Agency page beat map: today the text under the map ends '… Drag or zoom to explore. Source: gov/irvingtx/arrests. Boundaries are…'. The design's task removes 'Source: …' from that text. For the officer's arrest section you chose to show the source. Should the agency's beat map keep its source too?" Owner, 2026-12-28: "Keep the source". The agency map's text keeps "Source: {source}.", and {source} is the agency scope's stored `site_arrest_coverage.source_namespace`, shown as stored. For Irving: "Source: gov/irvingtx/arrests." Task 3.3 no longer removes the source; it reads it from the view.

## What waits on what

- Fully specified, and buildable once intake PR #107 is on intake `main` (tasks.md 2.1): 3.1, 3.2 (beat rows and boundaries), 3.3 (caption, the agency map's source text, no total line, hidden wrapper, month format, stored beat names), 3.4, 3.5, 3.7, 3.9 and 3.10 (the personnel sentence, under a map or alone). `site_arrest_coverage.arrest_without_beat_count` and `site_arrest_coverage.source_namespace` are built on that branch (tasks.md 2.3 and 2.4).
- Waiting on nothing: 3.6 (restore `openspec/specs/arrest-records/spec.md`).
- Waiting on the owner: nothing.
- Section 4 (live page check) and section 5 (landing) wait on all of the above.

## Open questions

None remain on 2026-12-28. The question about the "Source:" text on the agency page's beat map is answered under "Answered on 2026-12-28", item 2.
