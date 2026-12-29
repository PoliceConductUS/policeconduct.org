## Decision

Owner decision, 2026-11-18 (in session; no issue): "Message only" for record
pages, and page the authority's annotations by linking to its existing
data-annotations page. Owner decisions, review round 1 (2026-11-19): no label
says "ours"; messages say what is wrong and with which field. Owner decisions,
2026-11-22: the site is a view of the database and never guesses an
attachment; each annotation has a message code that the build joins to a
stored message; intake attaches each annotation to one record (its rule D11: a
linked person first, then a linked agency, then the record whose page shows
it, then the licensing authority), which replaced that day's first decision
that annotations about a person attach to the licensing authority; say
"annotations", never "notes".

Record pages: `DataAnnotations` renders each annotation as
`annotationNoteLabel(entry)` followed by `annotationDisplay(entry).message`.
It renders no field name, value, replacement value, source, record ID or
evidence, and no `details` element. `RecordDataNotes` and
`PersonnelAssignments` keep passing annotations through `DataAnnotations`
unchanged, so the intake contract check in `parseAnnotations` still runs.

Labels: `annotationNoteLabel` returns "Warning", "Data error" or "Correction"
from the stored `type`. The same labels show on record pages and in
`DataAnnotationIndex`. The former "Excluded record" and "Excluded duplicate"
labels matched message text, so they are gone.

Messages: the message is intake's. Intake's change `supply-site-display-data`
adds `data_annotation.message_code` and the manual-records table
`data_annotation_message` (tasks 4.1-4.3, design D5). The site joins the code
and shows the stored `message` unchanged (task 2.4). The site does not rewrite
a message or match its text; `annotationDisplay` already passes the message
through (`84c5cec`). The rule that a message says what is wrong and with which
value is intake's requirement "Public messages hold no internal identifiers".

Licensing authority page: `RecordDataNotes` is removed from
`src/pages/[category]/licensing-authority/index.astro`. The page already links
to `licensing-authority/data-annotations/`, which pages the annotations with
`annotationPages` (50 per page) and `DataAnnotationIndex`. No new route or
component.

Which annotations an authority's subpage lists: those intake attaches to it.
Intake sets one attachment column on every annotation by its rule D11 (intake
`supply-site-display-data`): a linked person, else a linked agency, else the
record whose page shows it, else the licensing authority.
`public.site_annotation` gives the attachment as `entity_kind` and
`entity_id`, and `authorityAnnotations` keeps the entries whose `entity_kind`
is `LicensingAuthority` and whose `canonical_id` is the authority's ID (task
3.4). The site reads no other fact and never picks an authority from a source
namespace.

Where an annotation links (`record_url`): intake decides and stores it
(owner, 2026-12-23: "Code moves to intake"). `public.site_annotation.record_url`
is the page of the record the annotation is attached to; for a licensing
authority it is the authority's `licensing-authority/data-annotations/` page,
because the authority page no longer lists annotations (intake migration
`20261223020000_site_annotation_record_url.sql`). The site shows that path as
stored: `collectDataAnnotations` reads the column, joins no `page_path` row
and appends nothing. A record whose own page has no published `page_path` row
(an agency, a location or a person) has a null `record_url`, so no link, and
stays in the central index and CSV (`2445cd6`, `cc0c973`).

Annotations about a person: intake attaches them to the person (D11). They
show on the person's page when it has a published `page_path` row, and in the
central index (`/data-annotations/`) and its CSV, linked to the person's page
when it is published. They do not show on an authority's subpage.

Data-annotations listings and CSV: columns unchanged.

## Carried-forward code (tasks.md section 6)

Section 6 is code catching up to requirements already in the main specs or in
this change's deltas.

- 6.1 implements "Complete filtered CSV download" (main spec): one prefix step
  in `annotationsCsv` before `quote`.
- 6.2 needs no code: an agency annotation's `record_url` is the stored
  `site_annotation.record_url`, which intake takes from the agency's published
  `page_path` row, so the site builds no agency URL that could differ from it.
- 6.3 memoizes `annotationPages`, with no change in output.
- 6.4 regenerates the contract from intake; the site has no owner lookup to
  keep in step with it.
- 6.5 implements `analytics-measurement` "form_submit_success stays un-marked"
  (owner Q23).
- 6.6 and 6.9 are documentation and dependency upkeep, with no behavior.
- 6.7 moves one requirement between capabilities, text unchanged.
- 6.8 is intake upkeep.

## Risks and limits

- Repository order: (1) intake applies `supply-site-display-data` tasks
  4.1-4.3 (message codes); (2) the shared local database is reloaded from
  intake; (3) this change's task 2.4 merges; (4) task 6.4 regenerates the
  contract. Task 2.4 fails the build on a missing column or table, so merging
  it before (2) breaks every build. Sections 2.3, 2.5, 3, 5 and 6 (except
  6.4) do not wait on intake. This change is archived only after tasks 2.4,
  6.4 and 6.8 are done.
- Until step (3), the site shows the stored `data_annotation.message`.
- On an authority's subpage, rows whose record is the authority link to that
  same subpage. Accepted; no change to `DataAnnotationIndex`.
- The field column of the index and CSV shows the stored field name, for
  example `location_path_id`, because the site no longer relabels fields
  (`84c5cec`). A reader-facing field label waits on intake's open question 8
  in `supply-site-display-data`.
- The authority test needs local data with an authority that has more than 50
  annotations whose record is that authority; task 3.3 makes it fail with a
  clear message if none exists.
- Non-goals: no change to listing or CSV columns, no new route or component,
  no field-name map, no message rewrites.

## Verification

- Record-page annotation test in `tests/e2e/data-annotations.spec.ts`: the
  annotation shows label and message, and no evidence, value, source or record
  ID.
- An `excluded_records` annotation shows its type label and message, and not
  `excluded_records` or its JSON.
- Labels read "Warning", "Data error" and "Correction".
- The message is the stored message for the annotation's message code.
- The licensing-authority page has no "Source data annotations" region and
  links to its data-annotations page, which lists the annotations attached to
  the authority.
- Annotations whose record is an authority have `record_url`
  `<state>/licensing-authority/data-annotations/`.
- Listing and CSV columns are unchanged; existing coverage:
  `tests/unit/data-annotations.test.mjs` "native warnings and errors retain
  supporting evidence" and the e2e test "active native annotations render in
  the public index and CSV".
- Build `/tx/licensing-authority/` before and after.
- `npm run validate` on the final committed head.
