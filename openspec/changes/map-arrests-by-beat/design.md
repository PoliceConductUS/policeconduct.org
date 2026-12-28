# Design: arrest beat maps

## Aligned on 2026-12-27

This design, with proposal.md, plan.md, tasks.md and the specs, was rewritten to match what intake built (intake change `import-arrest-records`, design D1 and D4) and the owner's rulings. Owner standing rule, 2026-12-23: design or task text that contradicts the current architecture or recorded decisions is rewritten to match. No feature was added.

- Removed the row for arrests with no beat (the "not-mapped count") from the data, the panel, the count list, the build check and the tests. Owner, 2026-12-26: "missing data is skipped and an annotation is added". `site_arrest_breakdown` has no row for a missing value, and the site adds none. The page shows the beat rows the database has and the agency's annotation.
- Removed the check that beat counts add up to the scope's total. Owner, 2026-12-27, asked how booking 2601508 (one incident in beat 52, one in beat 23) is counted: "Once in each beat". A booking counts once in each beat any of its incidents has and once in the scope's total, so beat rows can sum to more than the total, and bookings with no beat make them sum to less.
- Names now match the views: the dimension is `arrest_beat`, its `bucket` is `police_beat.id`, the count is `arrest_count`, and the beat is recorded on `arrest_incident.police_beat_id` (not `arrest.police_beat_id`).
- An `agency_personnel` scope counts `arresting` links only (intake migration `20261227000000_arrest_officer_roles.sql`).
- The annotation message is the text stored on the annotation. `data_annotation_message` does not exist (intake `supply-site-display-data` task 4.1 is open), and this change does not wait for it.
- The gates in tasks.md section 2 state what intake has built and what is still missing.
- What the removed row leaves undefined is listed under "Open questions" below. Nothing was designed in its place.

## Data

All map data comes from the intake change `import-arrest-records`:

- `site_arrest_coverage`: one row for each scope (an agency, or an agency plus one `agency_personnel` row; key `(agency_id, agency_personnel_id)`, with `agency_personnel_id` null on the agency's row), with `first_month`, `last_month` and `arrest_count` (distinct bookings). An `agency_personnel` row counts the bookings linked to it with the role `arresting` only.
- `site_arrest_breakdown`, rows with `dimension = 'arrest_beat'`: one row per beat with arrests in that scope (key `(agency_id, agency_personnel_id, dimension, bucket)`), with `arrest_count`. The `bucket` is the `police_beat.id` of the beat. There is no row for arrests with no beat.
- `police_beat`: the boundary (`code`, `name`, `geometry`) of the beat each row names. The site joins `police_beat.id` to the row's `bucket` and matches no code or name. The beat itself is recorded on `arrest_incident.police_beat_id`, one for each incident of a booking.
- The annotation `arrest_without_beat` on the agency, with its count and its stored message (`data_annotation.message`, read through `site_annotation` by `src/lib/data/data-annotations.ts`). Irving today: "No police beat is recorded for 12464 of this agency's arrests." `data_annotation_message` (intake `supply-site-display-data`) does not exist yet; this change reads the message stored on the annotation and does not wait for it.

## How bookings are counted

- A booking counts once in each beat that any of its incidents is in, and once in the scope's `arrest_count`. Owner, 2026-12-27, asked how booking 2601508 (one incident in beat 52, one in beat 23) is counted: "Once in each beat".
- A booking with no beat on any incident is in no beat row. Owner, 2026-12-26: "missing data is skipped and an annotation is added".
- So the beat rows of a scope do not add up to its `arrest_count`. Irving today: 41,211 arrests; beat rows sum to 28,749 for 28,747 bookings with a beat (two bookings are each in two beats); 12,464 arrests have no beat.
- The site computes no missing-data row and no total of its own. It shows the rows and values the database has.

The site reads no other arrest-record field (intake `import-arrest-records` D7).

## Interior label point

Each beat label sits on a point inside its polygon, not on the bounding-box center. `src/lib/data/arrest-beats.ts` scans the polygon with horizontal lines and picks the middle of the widest interior span. Holes are excluded from the span. For a MultiPolygon, the widest span across all parts wins. This keeps the label inside concave beats and beats with holes.

## Label placement

`src/components/ArrestBeatMap.astro` draws compact labels (beat name · count). When a label would overlap another, the script searches nearby spots for a free one and draws a connector line from the label to its anchor. When no free spot is found, a label stays on its anchor and may overlap. Placement reruns on zoom, move and resize.

## Which beats are drawn

After tasks 2.1, 3.1 and 3.2: the map draws exactly the beats in its scope's `arrest_beat` rows of `site_arrest_breakdown`, each with its `police_beat` boundary (owner decision Q34). A grouped view has no row for a beat with no arrests, so the site filters nothing (AGENTS.md "The Site Is A View Of The Database"). Intake places incidents in beats by location, including beats the city marks inactive, so an inactive beat with arrests is drawn with its count. Arrests with no beat are in no row, and the map and the count list show no row for them. Intake records one annotation on the agency with the count (owner decision Q34), which the agency page shows as stored through `RecordDataNotes`.

## Personnel map scope

A personnel map shows the counts of one `agency_personnel` row from the personnel scope of `site_arrest_coverage` and `site_arrest_breakdown`. Its boundaries are the `police_beat` rows that those beat rows name. Intake links each arrest to its officers through `arrest_agency_personnel`, and the views count the links with the role `arresting`; the site does not match records by source, months, names or codes.

## Boundary snapshot

The boundaries are one supplied snapshot with no dates, and the map says so. There is no basemap: polygons are drawn on a plain background because pages make no calls to other sites.

## Open questions

Each came from removing the row for arrests with no beat, or from the counting rules. None is designed here; each needs an owner decision before its task is built.

1. **Does the map panel or the count list show a total, and which number?** The old design showed the total next to the not-mapped count, and the count list ended with Not mapped and Total. Example, Irving agency: the beat rows sum to 28,749; `site_arrest_coverage.arrest_count` is 41,211; 28,747 bookings have a beat. A Total line of 41,211 under rows that sum to 28,749 does not add up, and the site may not compute 28,749 or 28,747 itself. Options:
   - Show no total on the map; the rows and the agency annotation stand alone.
   - Show `arrest_count` (41,211) with a label that says it is all of the scope's arrests, not the sum of the rows.
   - Intake adds the number of bookings with a beat (28,747) to the database, and the map shows that.
2. **What does a personnel map show about that assignment's arrests with no beat?** The annotation is one per agency (12,464 of the agency's arrests) and shows on the agency page. No annotation or row exists for one `agency_personnel` scope. Example: the Irving assignment with the most arrests has 640, of which 475 have a beat and 165 have none; its map would show beats that cover 475 arrests and say nothing about the other 165. Options:
   - Show the beat rows only.
   - Also show the agency's annotation on the personnel page.
   - Intake adds an annotation or count for each `agency_personnel` scope.
3. **Personnel map caption.** The caption in tasks.md 3.3 is "Recorded arrests linked to this agency assignment". The view counts only arrests where the person is the arresting officer; an arrest where the person assisted, transported or booked is linked to the assignment but not counted. Options:
   - Keep the caption.
   - Change it to say the counts are arrests where this person is the arresting officer.
