# Publish from selected agencies

Repositories: **[intake]** `PoliceConductUS/intake`, **[website]**
`PoliceConductUS/policeconduct.org`.

## Summary

The database holds every valid record. One rule selects agencies (see "The
agency rule"). A row is **reached** when the graph walk, starting at the
selected `agency` rows and every `federal_agency` row, arrives at it along
the approved foreign-key edges, each followed away from the roots (see
"The graph"). Only reached rows get their own page.

- The page of an `agency`, `personnel`, `reviews`, `civil_cases`, or
  `licensing_authority` row
  shows every row related to it; a related row is a link when it is
  reached and text otherwise.
- Location pages, index pages, and home-page lists and counts hold reached
  rows only.

Apart from the per-route list rules in "What is published", nothing else
decides what is published.

## Why

The product owner wants the site to show the agencies a resident can still
act on: an agency with a `Current` `agency_personnel` row, or a `Former`
row that ended within the state's Section 1983 filing period (the time limit for a
federal civil-rights lawsuit against police). Federal offices are always
shown. Imported data is permanent, but the selected set changes every day
as the filing period rolls forward, so selection belongs at refresh, not
import.

Today four definitions of "current" decide it: intake import
(`selectAgencyGraph`), the website's `scripts/refresh-build-projections.mjs`
(`currentAssignmentSql`), PR #99's `site_agency_page_selection`, and
`end_date is null` in website e2e tests. "Intake changes" and "Website
changes" list what each does today and what replaces it.

Example: `loren-hansell-342089` (TCOLE 1741765) has an `agency_personnel`
row at Bastrop County Sheriff's Office, but none for his 2024-05-13 to
2024-10-24 Telecommunications Operator job at Bastrop County Emergency
Communications (TCOLE 21120), because import dropped that agency. Three
tests in `tests/e2e/civic-record-coverage.spec.ts` fail on data like this
(see "Tests").

This replaces intake `agency-record-selection` (archived change
`2026-09-27-select-agency-reachable-records`) and the website rules in
`openspec/specs/public-record-coverage/spec.md` ("Agency has current
personnel") and `current-schema-consumers/spec.md` ("Federal office has no
current personnel").

## Approaches

### Where selection happens

- **Select at import (today's intake).** Rejected: import is permanent,
  the selected set changes daily, and it drops `agency_personnel` history.
- **The website selects.** Rejected: acquire also needs the selected set,
  so a website rule would be a second implementation.
- **Import everything; select and walk at refresh, in intake (chosen).**

### How edge direction is decided

- A hand-written edge list in code: every schema change needs a code
  change. Rejected.
- A direction comment on every foreign key: string parsing, and lost when a
  constraint is dropped and re-added. Rejected.
- `ON DELETE` actions: inconsistent today (`agency_personnel.personnel_id`
  cascades, `agency_personnel.agency_id` does not). Rejected.
- Separate Postgres schemas for reference and operational tables: moves the
  reference and operational tables and every query that names them. Rejected.
- **Direction from distance to the roots, table roles in `meta.catalog`,
  and an approved copy of the graph in the database (chosen).**

## Decided by the product owner

- Intake imports every valid record; the refresh decides.
- One agency rule; everything else is reach along a graph derived from the
  schema's foreign keys; schema changes extend it without code changes.
- Graph metadata lives in the database; this design uses `meta.catalog`.
- The approved graph is stored in the database; changes are approved in a
  migration.
- `federal_agency` rows are roots; federal offices are always selected.
- Filing periods come from the manual source, as in force now, for states
  with agencies.
- CourtListener, Clearinghouse, and YouTube search selected agencies only.
- No history of selection is kept.
- A record's page shows every related row; rows without a page show as
  text.
- Licensing authority pages only when reached.
- `reviews` and `civil_cases` incident locations are not edges.
- A case reached only through a review's `review_links`, and a license no
  `agency_personnel` row references, are not reached; both still show as
  related rows.
- A source may report employment directly (`reported_employment`); Oregon
  inactive with no end date is `Former` with an unknown end.
- `NO_PERSONNEL` and `InitialAgencyRoots` are deleted; redirects come from
  the diff between builds.
- (2026-12-04) An end date on or after as-of is `Current` until that
  date; home-tile personnel = people with a `Current` row at a selected
  agency in the state; `agency-staff-other-job-cases` stays; MN POST
  leavers stay `Current` (accepted limit).
- (2026-12-04) One list holds the URLs this build creates and the URLs
  that aged out (they would be created if the filing-period cutoff were
  ignored). The build exports it; today's redirect check,
  `scripts/verify-redirect-coverage.mjs`, passes a removed URL only when
  it is in the list as aged out. The database knows nothing about other
  builds. This change does not wait for `atomic-sha-deploys`, whose design
  is updated to carry the same rule. On the first deploy, every URL the
  check fails is listed in `route-absences.json` with one reason.
- (2026-12-04) An agency whose only rows are `Former` with an unknown end
  is neither selected nor aged out. When one stops being selected, the
  redirect check fails its removed URLs, and they get `route-absences.json`
  entries by hand.
- (2026-12-04) PR #99 does not add `reviews.agency_id`.
- (2026-12-04) MN POST roster job rows are re-keyed by agency and license; the
  `assignment-identities` spec is rewritten to match, and records that
  point at MN job rows are repointed.
- (2026-12-04) The refresh does not compare the graph with
  `meta.approved_edge`; CI does.

## Calls made in writing this up (for product-owner approval)

Each is specified in the section named.

- Direction rules and the walk ("The graph").
- `Unknown` does not select ("The agency rule"); a known end date wins
  over `employed` ("Employment status").
- A missing filing period that an agency needs stops the refresh and
  acquire; a broken place, area,
  state chain of an agency in `reached_record` stops the refresh ("The agency rule", "The
  refresh").
- A build fails when another refresh replaced its data before it
  finished (`.release/refreshed-at`, "The refresh").
- The refresh is called by the website build with `SITE_AS_OF` or the
  UTC date ("The refresh").
- The report summary's single `agencyName`, `agencySlug` and
  `agencyCanonicalPath` fields are deleted: no page renders them, and a
  report's agencies are those of the officers it names
  (`site_report_personnel`), which the report page already shows.
- In the redirect check, the lookup drops a trailing `page/N/` or
  `watch/{videoId}/`, and a removed `page/N/` page passes when its list
  page is still built ("Website changes"), an exception to the 2026-12-04
  "only when it is in the list as aged out".
- The first-deploy reason text ("Website changes").
- The new names in "Migrations and CLI".
- `/personnel/` lists reached `personnel` with a `Current` row ("What is
  published").
- Count views are materialized so a count and its list come from one
  refresh ("The refresh").
- Stored annotation links stay and are filtered ("What is published").
- The initial filing period values ("Filing periods").
- `minOfficers` is removed, so acquire searches every selected agency
  ("Acquire"); today `minOfficers: 1` skips only the 7 federal offices
  with no `agency_personnel` row.

## Definitions

- **Valid record:** passes the source's malformed-record validation and is
  not in an `excluded.yaml`.
- **Federal office:** an `agency` row with `parent_federal_agency_id` set.
- **As-of date:** the date a selection is computed for, stored once per
  refresh in `site_refresh`; every site view reads it, never the clock.
- **Filing period:** the whole number of years a state allows for a
  Section 1983 claim, the state's personal-injury limitations period, as
  of the `StateFilingPeriod` record's last edit; the record is edited when
  the law changes.
- **Table:** a `pg_class` row with `relkind in ('r','p')` in `public`, not
  owned by an extension (`pg_depend.deptype = 'e'`). Views and
  materialized views are never tables.
- **Page table:** `agency`, `federal_agency`, `location_path`,
  `personnel`, `reviews`, `civil_cases`, `licensing_authority`.
- **Place, area, state chain:** the agency's `location_path` row has a
  parent of level `administrative_area` whose parent is of level `state`.
- **Within:** a row is within a `location_path` when its location is that
  row or a descendant, through PR #99's `site_location_ancestor`.
- **PR #99:** the open, unmerged intake pull request
  `supply-site-display-data` (branch `site-data-from-intake`). It adds
  database views that the website reads in place of `build_page_payload`.

## Employment status

New nullable column [intake] `agency_personnel.reported_employment`,
values `employed` or `not_employed`, set by a source that states directly
whether the person works at the agency. Null means the source does not
say. Oregon sets it from its active/inactive flag; MN POST's current roster
sets `employed`; TCOLE sets nothing.

`public.employment_status(ap agency_personnel, as_of date) returns text`
and `public.employment_end(ap agency_personnel) returns date`,
`language sql stable`. The logic moves out of PR #99's
`site_agency_personnel_employment`, which then calls them with the stored
as-of date. No other definition remains.

Start and end are each resolved as:

- the stored `start_date` / `end_date`;
- when that column is null, `data_source_values -> 'start_date' ->>
'effective_value'` / `data_source_values -> 'end_date' ->>
'effective_value'`;
- absent when both are null; otherwise valid only when it matches
  `^\d{4}-\d{2}-\d{2}$` and `pg_input_is_valid` accepts it as a date,
  and invalid otherwise.

`employment_end` returns the resolved end, or null when absent or invalid.

With a start that is absent or a date on or before as-of, and, when both
are present, an end on or after the start:

| End                      | `reported_employment` | Status                |
| ------------------------ | --------------------- | --------------------- |
| a date before as-of      | any                   | `Former`              |
| a date on or after as-of | any                   | `Current`             |
| absent                   | `not_employed`        | `Former`, end unknown |
| absent                   | `employed` or null    | `Current`             |

`employment_status` returns only `Current`, `Former`, or `Unknown`. Every other row is
`Unknown`: an invalid start or end, a start after
as-of, or an end before the start.

## The agency rule

[intake] `public.selected_agency(as_of date) returns setof public.agency`,
`language plpgsql stable`. An agency's state is the `location_path`
ancestor at level `state` of its `location_path_id`. For an agency that is
not a federal office, has no `Current` row, and has a `Former` row with a
known end (the only case that needs a filing period), the function raises naming
the agency when it has no state, and naming the state when the state has
no `state_filing_period` row. It does not check the place, area, state
chain (see "The refresh").

It returns the `agency` rows that are:

- federal offices, or
- have an `agency_personnel` row with status `Current`, or
- have one with status `Former` and an `employment_end` on or after
  `as_of - make_interval(years => years)` of the agency's state. An
  `Unknown` row, or a `Former` row with an unknown end, does not select.

It replaces PR #99's `site_agency_page_selection`, which is dropped.
PR #99's `site_agency_page`, `site_location_page`, `site_location_count`
and `site_personnel_state_count` take reached `agency` rows, and their
place, area and state from `location_path`. `site_location_count`,
`site_report_archive_report` (and with it
`site_report_archive_page.report_count`), and the location and federal
scopes of `site_civil_case_scope` count and list only reached `reviews`
and `civil_cases`, located as "Location of a row"
defines. `site_licensing_authority_page` and
`site_licensing_authority_count` hold only authorities with a `page_path`
row. Every other PR #99 page view keeps all rows; routes and links
filter through `page_path`.

`public.aged_out_agency(as_of date) returns setof public.agency` returns
the agencies `selected_agency(as_of)` does not return that have a
`Former` row with a known `employment_end`.

Dates: as-of 2026-12-03 with 2 years gives cutoff 2024-12-03; as-of
2028-02-29 gives 2026-02-28. An end on the cutoff selects; an end one day
before does not.

## Filing periods

[intake] table `public.state_filing_period`:

| Column             | Type                                                                        |
| ------------------ | --------------------------------------------------------------------------- |
| `location_path_id` | text primary key, references `location_path`; the row must be level `state` |
| `years`            | integer not null, greater than 0                                            |
| `citation`         | text not null                                                               |

Rows come only from the manual source (`sources/org/policeconduct/manual`)
as a new record kind `StateFilingPeriod` (migration, spec, artifact kind
`StateFilingPeriods`, entry in `sources/org/policeconduct/manual/kinds.ts`,
regenerated entity specs). It is added
to the kinds the early manual transform in `src/cli/data/reset.ts` loads
with `LocationPaths` and `LocationPathAliases`, which runs before any
source that calls `data.agencies`. Outside a
reset (`data update` does not run the manual source), the rows must already
exist; `selected_agency` raising on a missing period is the guard. Record
shape: `{location_path_id: "/tx/",
years: 2, citation: "Tex. Civ. Prac. & Rem. Code § 16.003"}`; `location_path_id` must
resolve to exactly one `location_path` row of level `state`, or the import
fails.

Initial rows, one per state with an agency that is not a federal office:

| State  | Years | Citation                             |
| ------ | ----- | ------------------------------------ |
| `/tx/` | 2     | Tex. Civ. Prac. & Rem. Code § 16.003 |
| `/mn/` | 6     | Minn. Stat. § 541.05, subd. 1(5)     |
| `/or/` | 2     | Or. Rev. Stat. § 12.110(1)           |
| `/wa/` | 3     | Rev. Code Wash. § 4.16.080(2)        |

## The graph

### Table roles

[intake] the metadata table:

```sql
create schema meta;
create table meta.catalog (
    schema_name text not null,
    table_name  text not null,
    column_name text not null default '',  -- '' for table-level metadata
    properties  jsonb not null default '{}'::jsonb,
    primary key (schema_name, table_name, column_name)
);
```

`meta` is not exposed through PostgREST; only the database owner writes
it. This change uses table-level rows only; column rows are ignored.

Every table has exactly one table-level row whose `properties ->> 'graph'`
is one of:

- `root`: distance 0.
- `record`: walked by the direction rules.
- `reference`: see "Direction", rule 3.
- `operational`: not part of the graph.

Roles today, written by the migration as literal INSERT rows:

- `root`: `agency`, `federal_agency`.
- `reference`: `location_path`, `licensing_authority`.
- `operational`: `location_path_geometry`, `location_path_alias`,
  `data_mutation_applied`, `coverage_homepage_windows`,
  `coverage_homepage_placements`, `legacy_data_annotation_evidence`,
  `data_annotation`, `data_annotation_type`, `state_filing_period`,
  `site_refresh`, `reached_record`.
- `record`: every other table. `build_page_payload`, `agency_zip_index`
  and `location_path_closure`, which this change drops, get no row.

Tables PR #99 adds that are not built yet get a role in the migration
that adds them:
`license_action_type` is `reference` (reached from `license_action`,
distance 4); `administrative_area_kind`, `license_action_text`, and
`data_annotation_message` are `operational`.

### Direction

Nodes are the `root`, `record`, and `reference` tables. Edges are foreign
keys from `pg_constraint`; a key joins on every one of its columns.

1. `root` tables are at distance 0.
2. A table's distance is the fewest foreign-key hops from a root, counting
   keys in either direction; no hop leaves a `reference` table except its
   self-reference.
3. A foreign key is an edge from the table at the smaller distance to the
   table at the larger one. A key between tables at the same distance is
   not an edge. No edge leaves a `reference` table except its
   self-reference, followed from child to parent. A `record` table's
   self-reference is not an edge.

`meta.check_graph()` raises, naming the table, when a role is missing or
invalid or names a missing table, when a `record` or `reference` table has no distance, or when a
node table lacks a one-column primary key (`reached_record` keys rows by one
text id). A table that needs a composite key gets a one-column surrogate
primary key.

### The approved graph

[intake] `meta.approved_edge`:

| Column               | Type                                  |
| -------------------- | ------------------------------------- |
| `constraint_name`    | text                                  |
| `from_table`         | text                                  |
| `to_table`           | text                                  |
| `key_table`          | text, the table that declares the key |
| `key_columns`        | text[], in `conkey` order             |
| `referenced_columns` | text[], in `confkey` order            |
| `distance`           | integer, of `to_table`                |

Primary key `(constraint_name, key_table)`. Table names are
schema-qualified (`public.agency`), as in `reached_record`. Every edge between
different tables goes from distance d-1 to d. A `reference` self-reference
is stored with `from_table = to_table` and `distance` equal to its table's.
`graph approve` also prints the foreign keys that
are not edges, so a reviewer sees them. CI runs `graph approve` on the
merged head and fails when it would write a migration.

- `npm run cli -- graph approve` [intake] builds a throwaway database from
  the branch's own migrations, in the same container as
  `test/cli/database/intake-postgres.ts`, runs `meta.check_graph()`, derives the
  graph, and writes a new migration that inserts and deletes the
  `meta.approved_edge` rows that differ. The pull request diff shows every
  edge that changed. It never reads the shared database.

### The walk

The refresh fills `reached_record(table_name text, row_id text, published
boolean, primary key (table_name, row_id))` by running the walk twice:
first from every `federal_agency` row and every `selected_agency(as_of)`
row, inserting with `published` true; then from every
`aged_out_agency(as_of)` row, inserting only rows not already present,
with `published` false. Elsewhere, "reached" means in `reached_record`
with `published` true, and "in `reached_record`" means either value.

1. Insert the roots, with `row_id` the primary key as text.
2. For each `meta.approved_edge` row where `from_table` differs from
   `to_table`, in order of `distance`: when
   `key_table` is `from_table` (`agency_personnel.personnel_id`, from
   `agency_personnel` to `personnel`), insert the `to_table` rows that
   `from_table` rows in `reached_record` reference; when `key_table` is
   `to_table` (`agency_personnel.agency_id`, from `agency` to
   `agency_personnel`), insert the `to_table` rows that reference
   `from_table` rows in `reached_record`.
   The inserted `row_id` is the `to_table` primary key. A key with a null
   column reaches nothing. A row reached by several edges is inserted
   once.
3. Follow each stored `reference` self-reference recursively until the row with
   no parent.

### The graph today

Distances: 0 `agency`, `federal_agency`; 1 `agency_personnel`,
`agency_phone_numbers`, `agency_arrest_profile`, `location_path`; 2
`personnel`, `license`, `review_personnel`, `civil_case_personnel`,
`coverage_link_agency_personnel`, `discipline_agency_personnel`,
`arrest_profile`; 3 `reviews`, `civil_cases`, `coverage_links`,
`discipline`, `personnel_education`, `personnel_photo`, `license_action`,
`authority_license`; 4 `review_links`, `civil_case_links`,
`licensing_authority`.

Edges (from, to):

- `agency` → `agency_personnel`, `agency_phone_numbers`,
  `agency_arrest_profile`, `location_path` (two constraints:
  `agency_location_path_id_fkey` on `location_path_id`, and composite
  `agency_location_path_place_fkey`)
- `location_path` → its parent `location_path`
- `agency_personnel` → `personnel`, `license`, `review_personnel`,
  `civil_case_personnel`, `coverage_link_agency_personnel`,
  `discipline_agency_personnel`, `arrest_profile`
- `review_personnel` → `reviews`; `civil_case_personnel` → `civil_cases`;
  `coverage_link_agency_personnel` → `coverage_links`;
  `discipline_agency_personnel` → `discipline`
- `personnel` → `discipline`, `personnel_education`, `personnel_photo`
- `license` → `license_action`, `authority_license`
- `authority_license`, `discipline` → `licensing_authority`
- `reviews` → `review_links`; `civil_cases` → `review_links`,
  `civil_case_links`

Not edges: `agency.parent_federal_agency_id` (both distance 0); `personnel`–`license` (both 2);
the direction `review_links` → `civil_cases` (the key
`review_links.civil_case_id` is an edge only from `civil_cases` to
`review_links`); every key from `location_path` or `licensing_authority`
toward another table, including `reviews.location_path_id`,
`civil_cases.location_path_id`, and `licensing_authority.location_path_id`.

Consequences:

- `personnel` does not reach its other `agency_personnel` rows, so a
  shared civil case or review does not spread to people at unselected
  agencies.
- `location_path` rows are reached only through agencies and their
  parents. The one review at `/mn/jackson-county/alba-township/`, a place
  with no agency, keeps that path in its URL; the place gets no page and
  shows as text in the review's breadcrumb.
- A `personnel` row with no `agency_personnel` row is never reached, as
  today.

## The refresh

[intake] PR #99's `public.refresh_site_projections()` is dropped and
replaced by `public.refresh_site_projections(as_of date) returns timestamptz`,
`language plpgsql`, one transaction:

1. Replace the one row of `site_refresh(refreshed_at timestamptz not null,
as_of date not null)`, with `refreshed_at` from `clock_timestamp()`.
2. `meta.check_graph()`.
3. Truncate and fill `reached_record` (see "The walk"); `analyze` it.
4. Refresh every materialized view in a fixed order, each after every
   view it reads, tested against the view dependencies in
   `pg_depend`/`pg_rewrite`, `site_annotation` last.
   Every count view the website reads
   becomes materialized (PR #99's plain `site_agency_count`,
   `site_personnel_count`, `site_federal_agency_count`,
   `site_personnel_state_count`, `site_location_count`), so a count and
   its list come from the same refresh.
5. `assert_site_projections()`: PR #99's assertions, except its check that
   every review has an `incident_date` is replaced by one that every
   review in `reached_record` has one; plus every `agency` in
   `reached_record` has the place, area, state chain.
6. Return `refreshed_at`.

If any step raises, the transaction rolls back, the previous projections
stay, and the caller fails.

Caller: [website] `scripts/refresh-build-projections.mjs` is reduced to
`select public.refresh_site_projections($1)`, with `$1` the `SITE_AS_OF`
environment variable or, when unset, the UTC date. `npm run build`,
`scripts/dev.mjs`, and e2e run the refresh. When `RELEASE_ID` is set (only
`npm run build` sets it), it writes the returned `refreshed_at` to
`.release/refreshed-at` and every `page_path` row, as a JSON array of
objects with the row's columns, to `.release/page-path.json`, both git-ignored and outside `dist/`.
`scripts/build-release.mjs`
removes both files at start with `.release/id` and `.release/data`, and,
after `scripts/write-release-news.mjs` and before writing `.release/id`,
runs `scripts/verify-refresh-unchanged.mjs`, a new script that fails when
`site_refresh.refreshed_at` no longer equals `.release/refreshed-at`.
`scripts/deploy-release-guard.test.mjs` stubs it as it stubs
`write-release-news.mjs`.

## What is published

### `page_path`

[intake] One materialized view, `page_path`, replaces PR #99's
`site_page`. It reads base tables, `reached_record`,
`site_location_ancestor`, `site_location_state`,
`site_agency_staff_other_civil_case`, `site_agency_personnel_employment`
and `site_personnel_headline_assignment`. Columns: PR #99's `path`,
`page_type` (PR #99's per-kind values), `entity_kind`, `entity_id`,
`state_path`, `state_code` and `lastmod`, plus `status` (`published` or
`aged_out`). `page_path` computes `state_path`, `state_code` and
`lastmod` by PR #99's rules (the comments on each page view in
`20261123200000_site_page_views.sql`); the page views take their paths
and these columns from it and compute none of their own. Rows:

- one per page-table row in `reached_record`. `entity_kind` is `Agency`,
  `FederalAgency`, `LocationPath`, `Personnel`, `Review`, `CivilCase` or
  `LicensingAuthority`. `status` is the row's `published` flag:
  `published` when true, `aged_out` when false.
- one per list route in "Routes" (exactly PR #99's `topic` and `report_archive`
  routes, and `counties/`, `places/` and `agencies/`, which get
  `page_type` `location_list`, `entity_kind` `LocationPath` and the
  owning location's id) whose owner has a
  `page_path` row and whose list has rows: for an "all related" list,
  any related row; for a "reached only" list, the list as its Routes row
  and "Location of a row" define it, reading every "reached" in them as in
  `reached_record`.
  `status` is `published` when the owner is `published` and the list has
  rows as a published page shows them (for "reached only", reading every
  "reached" as `published` true), and `aged_out` otherwise.

`site_topic_page` and `site_report_archive_page` take their `published`
rows from `page_path`. Unique index
on `path`, as in PR #99; PR #99's duplicate-path check stays.

Sitemap `lastmod` reads `published` rows. `page/N/` routes are not in
`page_path`; the website owns page sizes.

A list of related rows left-joins `page_path` on `entity_kind`,
`entity_id` and the related row's own `page_type`, and shows a related row
as a link when it has a `published` `page_path` row and as
text otherwise. A related row with no page table of its own
(`agency_personnel`, `license`, `discipline`) shows as text, with its
`agency` or `personnel` linked by the same rule.

### Routes

Placeholders: `{state}`, `{area}`, `{place}`, `{agency}`, `{slug}` are
`location_path` and slug segments; `{loc}` is any of `/{state}/`,
`/{state}/{area}/`, `/{state}/{area}/{place}/`. "Reached only" means only
reached rows; "all related" means every related row, linking only reached
ones. A route with a `page_path` row is built exactly when that row is
`published`; other routes follow this table. Routes not listed are
unchanged.

| Route                                                                                                                                    | Owning row                    | List contents                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{loc}`                                                                                                                                  | reached `location_path`       | reached `location_path` children (direct); reached `agency` rows within; reached `reviews` within; reached `civil_cases` linked to reached `agency` rows within                                                                                                                                                                                             |
| `/{state}/counties/`, `/{state}/{area}/places/`, `/{state}/{area}/{place}/agencies/` and their `page/N/`                                 | reached `location_path`       | reached direct children, or reached `agency` rows at the place                                                                                                                                                                                                                                                                                              |
| `{loc}reports/`, `{loc}reports/{yyyy}/`, `{loc}reports/{yyyy}/{mm}/`, `{loc}reports/{yyyy}/{mm}/{dd}/`                                   | reached `location_path`       | reached `reviews` within                                                                                                                                                                                                                                                                                                                                    |
| `{loc}civil-cases/`                                                                                                                      | reached `location_path`       | reached `civil_cases` linked to reached `agency` rows within                                                                                                                                                                                                                                                                                                |
| `/{state}/{area}/{place}/{agency}/` and its `personnel/`, `reports/`, `civil-cases/`, with `page/N/` under `reports/` and `civil-cases/` | reached `agency`              | all related: its `personnel` (one entry per person, rows nested); `reviews` and `civil_cases` through its `agency_personnel`; a separate "Cases from staff members' other jobs" section (in-flight `agency-staff-other-job-cases`); each case is a link when reached and text otherwise; the agency's `civil-cases/` route exists when either list has rows |
| `/{state}/{area}/{place}/reports/{yyyy}/{mm}/{dd}/{slug}/` and its `watch/{videoId}/`                                                    | reached `reviews`             | all related: `review_personnel` with `personnel` and `agency`; `review_links` with `civil_cases`; location breadcrumb                                                                                                                                                                                                                                       |
| `/civil-cases/{slug}/` and its `watch/{videoId}/`                                                                                        | reached `civil_cases`         | all related: `civil_case_personnel` with `personnel` and `agency`; `civil_case_links`; linking `reviews`                                                                                                                                                                                                                                                    |
| `/civil-cases/` and `page/N/`                                                                                                            | —                             | reached only                                                                                                                                                                                                                                                                                                                                                |
| `/personnel/{slug}/` and its `reports/`, `civil-cases/` (`arrests/`, `salary/`, `liability-costs/` not built today; unchanged)           | reached `personnel`           | all related: every `agency_personnel` row with its `agency`; `license`, `license_action`, `discipline`, `personnel_education`, `personnel_photo`, `arrest_profile`, `coverage_links`; `reviews` and `civil_cases` through every one of their `agency_personnel` rows                                                                                        |
| `/personnel/`                                                                                                                            | —                             | reached `personnel` with a `Current` row, with the state counts from the same rows                                                                                                                                                                                                                                                                          |
| `/federal/`                                                                                                                              | —                             | every `federal_agency`                                                                                                                                                                                                                                                                                                                                      |
| `/federal/{slug}/`                                                                                                                       | `federal_agency`              | its federal offices                                                                                                                                                                                                                                                                                                                                         |
| `/federal/{slug}/personnel/`, `reports/`, `civil-cases/`                                                                                 | `federal_agency`              | reached rows of its federal offices; its personnel count equals the `personnel/` list length, and `site_federal_agency_count.current_personnel_count` is an unlinked subcount                                                                                                                                                                               |
| `/federal/reports/`, `civil-cases/`, `budget/`, `liability-costs/`, `outcomes-by-income/`                                                | —                             | reached rows of every federal office; budget routes unchanged                                                                                                                                                                                                                                                                                               |
| `/{state}/licensing-authority/` and its `data-annotations/`                                                                              | reached `licensing_authority` | all related; each person is a link by the `page_path` rule                                                                                                                                                                                                                                                                                                  |
| `data-annotations` routes and CSV                                                                                                        | —                             | as in "Annotations"                                                                                                                                                                                                                                                                                                                                         |
| `/find-records/data.json`                                                                                                                | —                             | reached only                                                                                                                                                                                                                                                                                                                                                |
| home page                                                                                                                                | —                             | state tiles count reached `agency`, `reviews`, and `civil_cases` within, and `personnel` as `/personnel/` counts them; `coverage_homepage_placements` whose `coverage_links` row is reached                                                                                                                                                                 |

A person's headline agency keeps PR #99's rule, picking from all their
`agency_personnel` rows; it is a link only when the agency is reached.

Location of a row, for "within": `agency` by `agency.location_path_id`;
`reviews` by `reviews.location_path_id`; `civil_cases` by the agency of
each `civil_case_personnel` → `agency_personnel` row whose agency is
reached; `personnel` (state
counts and home tiles) by the agency of each `Current` `agency_personnel`
row, so a person with `Current` rows in two states
counts in both (none today). This replaces PR #99's `site-public-counts`
requirement that `site_personnel_state_count` counts each person once.

### Counts

A linked count equals the length of the list it links to. On an agency
page, the personnel total equals the `personnel/` list length, one entry
per person; the `Current`, `Unknown` and `Former` subcounts keep PR #99's
`site_agency_count` precedence (`Current`, then `Unknown`, then `Former`)
and are unlinked. The agency's civil-case count and its other-jobs count
are separate and never summed (in-flight `agency-staff-other-job-cases`);
each equals its own section. A count with no list
(home state tiles) counts reached rows within the location as defined
above.

### Annotations

An annotation is placed by its PR #99 attachment column (one of the seven
`*_id` columns on `data_annotation`, `data_annotation_one_attachment`);
`subject_kind`/`subject_id` stay the audit link only, as in PR #99.
`site_annotation` exposes the attachment's `(entity_kind, entity_id)` in
place of its PR #99 `page_path` and `page_type` columns and its `site_page`
join. An
annotation shows wherever that row is shown, including on a related row
that is not reached, and has a `data-annotations` route and a link only
when that row's own page has a `published` `page_path` row. PR #99's resolvers and
its assertion that every active annotation has an attachment stay. PR #99's stored `data_annotation.links` stay;
`site_annotation` returns a link's url only when its url before any `#`
equals the `path` of a `published` `page_path` row, and null otherwise;
so a link to a `page/N/` URL is null.

## Intake changes

### Import and sources

- Delete selection at import: `selectAgencyGraph` and
  `DataContext.selectAgencyGraph` (`src/cli/import/artifacts/data-context.ts`), `AGENCY_GRAPH_EDGES`,
  `AGENCY_GRAPH_ROOT`, `AGENCY_CASE_ROOT`, the Artifacts
  `personnelSourceNames` field (declared in `src/shared/io/Artifacts.ts`,
  copied in `src/cli/transform/source-transform.ts`) and its emission in
  MN POST, and the call in `src/cli/import/artifacts/config.ts`. Delete
  both `src/cli/import/artifacts/agency-graph.ts` and
  `src/cli/database/agency-graph.ts`; `agencyTableIsEmpty` goes with them,
  and its uses in `src/cli/data/index.ts` and
  `src/cli/import/artifacts/config.ts` go with `InitialAgencyRoots`.
  Remove `location_path_closure` from the test helper's `INTAKE_TABLES`.
  Delete the README lines that cite the deleted names.
- Delete `InitialAgencyRoots` and its loader, exports, CLI options, uses,
  and tests, and the tests of `selectAgencyGraph` and `agencyTableIsEmpty`
  (`test/cli/database/agency-graph.test.ts`,
  `test/import/artifacts/agency-graph.test.ts`, `agency-selection.test.ts`,
  `data-context-concurrency.test.ts`,
  `test/shared/io/agency-arrest-profile.test.ts`,
  `test/cli/data/update-initial-roots.test.ts`, and the mock in
  `test/cli/data/generate-secrets.test.ts`). In-flight intake changes `keep-state-under-one-root`,
  `publish-source-data-annotations` and `import-arrest-records` drop their
  `agency-record-selection` deltas.
- Oregon (`sources/net/bpl-orsnapshot/www/public-inquiry-cj/transform.ts`
  and `employment.ts`, and `src/cli/transform/employment.ts`, which holds
  `EmploymentEpisode` and the open-period drop): add the affiliation's
  `active` to `EmploymentEpisode`; keep an open-ended
  `agency_personnel` row whatever its `active`, and set
  `reported_employment` from it; keep agencies with no `agency_personnel`
  row. Ambiguous and untitled periods stay dropped (malformed input).
- MN POST (`sources/com/site/my/mnitservices/post-license-search`): one
  roster job row (`agency_personnel`) per agency and license, keyed
  `${agency.id}|${licenseId}`, instead of the last roster row overwriting
  every `rosterId` for the person and agency. The rollout `data reset`
  leaves only the new keys. History rows keep their keys. Every record
  that points at an MN roster job row points at the new key (today 1
  `coverage_link_agency_personnel` row, from `org/psvproject/arrest-tracker`,
  and no `discipline_agency_personnel` row). Current roster rows set `reported_employment =
employed`; a license that leaves the roster keeps its row and its
  `reported_employment = employed` (MN POST gives no end date).
- Clearinghouse (`sources/net/clearinghouse/api/transform.ts`): delete the
  `filed < minYear` drop, a transform-time drop of valid records,
  `CLEARINGHOUSE_MIN_YEAR`, `DEFAULT_MIN_YEAR`, the `BEFORE_MIN_YEAR`
  accounting, and their README lines; update in-flight
  `report-every-left-out-source-record`.
- Unchanged: malformed-record validation, `excluded.yaml`, submission
  approval, CourtListener and YouTube year limits, court lists, quotas.
  Intake never deletes records.

### Acquire

`data.agencies({ minOfficers })` (`src/cli/acquire/acquire-data-context.ts`,
typed in `src/cli/transform/source-transform.ts`) becomes
`data.agencies({ selectedOn })`, filtering on
`selected_agency(selectedOn)`; callers pass the run's UTC date. Order and cursor
(`officer_count desc, id desc`) are unchanged, as in-flight
`add-youtube-policeactivity-source` relies on them; `minOfficers` is
removed from both files, from each caller's `acquire.ts` and README, and
from that change. Callers: CourtListener
(its `states` filter stays), Clearinghouse, YouTube.

### Migrations and CLI

`meta.catalog` with its rows, `meta.approved_edge` with today's edges,
`meta.check_graph()`, `state_filing_period`, `reported_employment`,
`employment_status`, `employment_end`, `selected_agency`,
`aged_out_agency`, `site_refresh`, `reached_record`, the new
`refresh_site_projections`, `page_path` in place of `site_page`,
`site_agency_staff_other_civil_case`, `site_federal_branch` without its
`current_personnel_count > 0` filter, the `assert_site_projections()`
changes, and the view changes above. Drop `site_agency_page_selection`,
`build_page_payload`, `agency_zip_index` and `location_path_closure`.
PR #99's own migrations are edited in place. The new objects PR #99's
views read go in a migration dated before `20261122000000`, PR #99's
first; the drops of objects already on intake `main` go in a migration
dated after PR #99's last.
CLI: `graph approve`.

## Website changes

The website reads intake's `site_*` views and decides nothing.

- In `scripts/refresh-build-projections.mjs` (see "The refresh",
  Caller), delete every write and read of `build_page_payload`,
  `agency_zip_index` and `location_path_closure`.
- Delete those three tables' contracts in
  `scripts/validate-schema-contract.mjs`, and make it read columns from
  `pg_attribute` instead of `information_schema.columns`, so the
  materialized count views are found. In `AGENTS.md`, delete the
  build-projection exception and `build_page_payload.path` in the agency
  location rule.
- In `src/lib/coverage/held-counts.js`, count `published` `page_path` rows
  with `page_type = 'agency'`. Delete the `build_page_payload` guard
  (`OPTIONAL.PAGE_PAYLOAD`) and its fixture in
  `src/lib/coverage/report.test.mjs`.
- Every other reader of `build_page_payload` reads the `site_*` page
  views and `page_path` instead: `src/lib/data/agencies.ts`,
  `agency-detail.ts`, `build-payloads.ts`, `civic-topic-records.ts`
  (which reads `site_civil_case_scope` by `scope_path` in place of its
  own case SQL and `location_path_closure`),
  `civil-litigation-detail.ts`, `data-annotations.ts`,
  `federal-agencies.ts`, `personnel.ts`, `src/lib/report-detail.ts`,
  `src/lib/sitemap-lastmod.js`, `src/pages/personnel/[slug]/index.astro`,
  `scripts/verify-report-titles.mjs`. This is PR #99's owner decision to
  switch the website loaders, which PR #99 task 9.14 waits on.
- Delete `currentAssignmentSql` (`src/lib/data/annotation-access.js`) and
  `NO_PERSONNEL` (`src/components/CoverageLinks.astro`,
  `src/pages/personnel/[slug]/index.astro`,
  `src/pages/personnel/[slug]/[topic]/index.astro`,
  `src/lib/data/data-annotations.ts`), with their tests, documentation and
  EGM.md lines. The EGM.md lines that describe `build_page_payload`
  or today's refresh (`scripts/`, `src/lib/`, `src/lib/data/`,
  `src/lib/coverage/`, `src/pages/personnel/[slug]/`) are rewritten. The lines on
  the dropped tables in `docs/location-centric-build-projections-prompt.md`
  and `docs/place-first-navigation-implementation.md` are deleted.
- Delete the `current_personnel_count > 0` filters in
  `src/lib/data/federal-agencies.ts`. The queries that give every row a
  page read `page_path` instead: `loadStateAuthorityLink` and
  `loadStateAuthorityPaths` (`src/lib/data/licensing-authority.ts`),
  `loadCivilCaseList` (`src/lib/data/civil-cases.ts`),
  `src/pages/civil-cases/[slug]/index.astro`, `getStaticPaths` in
  `src/pages/personnel/[slug]/index.astro` and
  `src/pages/personnel/[slug]/[topic]/index.astro`, the agency and
  personnel paths in `src/lib/data/coverage.ts` (its
  `coverage_homepage_placements` query also joins `reached_record` with
  `published` true on `coverage_links`), and `loadAuthorityRecords`
  (`src/lib/data/licensing-authority.ts`, rendered by
  `src/components/LicensingAuthorityRecords.astro`).
- `scripts/generate-redirect-map.mjs` reads paths from `page_path` in
  place of `build_page_payload`; a redirect built from database rows
  targets only the path of a `published` row, or a `watch/` page under
  one. Its fixed redirects are unchanged.
- Redirect check (`scripts/verify-redirect-coverage.mjs`, run by
  `npm run validate:redirects` and by `scripts/deploy.sh`): it reads
  `.release/page-path.json`; a missing or malformed file fails the check,
  as a missing redirect map does today. For each URL in the prior sitemap
  (`PRIOR_SITEMAP`, by default production's) that is not
  built, has no redirect and is not in `route-absences.json`, drop a
  trailing `page/N/` or `watch/{videoId}/` to get its page's URL, and
  find the row in `.release/page-path.json` whose `path` equals that
  URL's pathname. The URL passes when that row's `status` is `aged_out`,
  or when the URL was a `page/N/` page and its list page is built in
  this build.
  Every other missing URL fails, and the check prints every failure (no
  50-failure limit).
  Pages that pass return the site's 404.
- First deploy: today's site builds `/{state}/licensing-authority/` for
  all 50 authorities; those not reached stop being built. Run `SITE_AS_OF=<date> npm run build` and
  `npm run validate:redirects`. Each failing URL gets a
  `route-absences.json` entry with the reason "Not reached from a
  selected agency (publish-from-selected-agencies)."; commit them, merge,
  then `npm run deploy -- prod` from `main` with the same `SITE_AS_OF`.
- Delete the `route-absences.json` entries whose reason begins with "The
  agency has no current personnel assignment" (139); the rule they cite
  is deleted.

## Branches and merge order

One branch per repository: [intake] `site-data-from-intake` (PR #99),
whose `design.md` D7/D8 and specs are rewritten to this design; [website]
`ddl-openspec`. Merge [intake] first, then [website]. The old website
fails to build against the new schema (it reads `build_page_payload`).
Database state during development and rollback is restored by the
product owner as needed.

## Specs changed

- [intake] `agency-record-selection`: selection requirements replaced by
  "intake imports every valid record", including "Reference data remains
  independent" and "Selection uses available case relationships";
  "Intake never deletes records" keeps its first sentence; "Preserve
  evidence and identity" keeps its MN `end_date` null and missing-data
  sentences; those and its other requirements (TCOLE invalid candidates,
  address validation, retired Texas duplicates, deferred MN identities,
  federal identities, arrest aggregates) stay in `agency-record-selection`.
- [intake] `oregon-dpsst`, `mn-post-discipline-coverage`, `assignment-identities` (MN POST rows keyed by agency and license).
- [intake] PR #99: `site-page-selection-views`, `site-page-views`,
  `site-build-projections`, `site-public-counts`,
  `annotation-page-attachment`, `site-display-facts`, `design.md` D7/D8,
  `tasks.md`. Corrections: current comes from `employment_status()`; the
  planned `agency_personnel.employment_status` column, D1's row for it,
  D2, the column's parts of tasks 2.1-2.4, open question 13, and their
  requirements in `site-display-facts` ("Assignments store an employment
  status") and `site-page-selection-views` are deleted;
  `site_federal_agency_branch` is `site_federal_branch`, listing every
  federal office; PR #99 builds `site_agency_staff_other_civil_case`, from
  base tables; `page_path` reads it.
- [intake] in-flight: `keep-state-under-one-root`,
  `publish-source-data-annotations`,
  `report-every-left-out-source-record` (also its MN `rosterId` text),
  `add-youtube-policeactivity-source`, `import-arrest-records` (gives
  each table it adds a `meta.catalog` role),
  `unknown-officer-records` (drop its `reviews.agency_id` mention),
  `type-annotation-envelopes` (drop its `agency-record-selection` mention
  for `publish-source-data-annotations`).
- [intake] PR #99, `reviews.agency_id` removed: every mention of it in
  PR #99's proposal, design, tasks, specs and migration comments. An
  agency's `report_count` stays as `site_agency_page` computes it, through
  `review_personnel`.
- [intake] PR #99 `person-annotation-attachment` (attachment columns are
  kept; reach replaces page selection).
- [website] `current-schema-consumers` (the `SITE_AS_OF` caller and the
  refreshed-at check; "Federal office has no current personnel" removed), `public-record-coverage`,
  `agency-browsing`, `annotation-employment`, `public-data-annotations`,
  `civic-index-pages`, `report-pages`, `state-licensing-authority`; in-flight
  `agency-staff-other-job-cases` (reads intake's view instead of its own
  SQL and `build_page_payload`), `fix-licensing-authority-annotations`,
  `paginate-long-lists`, rewritten to `page_path`.
- [website] in-flight `unify-header-search` and `map-arrests-by-beat`
  (task 4.5): read `page_path` instead of `build_page_payload`.
- [website] `shared-redirects`: the redirect check's input
  (`.release/page-path.json`), its exact lookup, and its pass rules; the
  redirect map's target rule.
- [website] in-flight `atomic-sha-deploys` (`design.md` "Route
  coverage" and "Redirect build", its spec, `tasks.md`): applies the
  redirect check's lookup and pass rules ("Website changes").
- [website] `report-case-links`: a report's case link renders only when
  the case is reached, and as text otherwise.
- [intake] new spec `publish-from-selected-agencies`: `employment_status`,
  `selected_agency`, `state_filing_period` and `StateFilingPeriod`,
  `meta.catalog`, `meta.check_graph`, `graph approve`, the walk,
  `employment_end`, `aged_out_agency`, `site_refresh`, `reached_record`,
  `refresh_site_projections(as_of)`, `page_path`, and acquire's
  `data.agencies({ selectedOn })`.

## Tests

[intake]:

- `employment_status`: each table row above; an invalid end, an invalid
  start, `2024-02-30`, a start after as-of, and an end before the start
  are `Unknown`; the `data_source_values` fallback; a known end wins over
  `employed`.
- `selected_agency`: end on the cutoff selects, one day before does not;
  as-of 2028-02-29 gives cutoff 2026-02-28; MN uses 6 years; `Unknown` and
  `Former` with unknown end do not select; a federal office with no rows
  is selected; a missing
  period raises naming the state, and an agency with no state that needs
  a filing period raises.
- `aged_out_agency`: an agency whose only rows are `Former` with an
  unknown end is in neither `selected_agency` nor `aged_out_agency`.
- Graph: CI on the merged head checks that the derived graph equals
  `meta.approved_edge`; `graph approve` writes a migration with only the
  differing rows, running it twice changes nothing, and it prints the keys
  that are not edges; a record table whose only key is to `location_path` has
  no distance and `meta.check_graph()` raises naming it; a missing role, an unknown
  role value, a role naming a missing table, and a composite primary key
  raise; the walk follows a
  composite key, skips null keys, and climbs place to area to state.
- Import: an agency with only ended rows is imported with its records;
  Oregon open-ended rows and agencies kept with `reported_employment`; MN
  multiple licenses at one agency kept, and a coverage link to an MN
  roster job row references the new key; Clearinghouse pre-2022 cases kept;
  `StateFilingPeriod` with an unknown or non-state path fails.
- Acquire filters on `selected_agency`.
- Refresh (vitest fixtures): a row inserted by both walk passes has
  `published` true; a row inserted only from an aged-out agency has an `aged_out` `page_path` row;
  a "reached only" list route has a row only when its list has a row in
  `reached_record`, and is `published` only when the owner is and the list,
  as a published page shows it, has a row (fixture: case X linked to
  published agency A elsewhere and to aged-out agency B at place Q, Q
  published only through agency C with no cases, gives `Q/civil-cases/`
  status `aged_out`); a review outside `reached_record` with no
  `incident_date` passes and one in `reached_record` raises; an agency in
  `reached_record` with a broken chain makes `assert_site_projections()`
  raise naming it; the refresh order matches the view dependencies and
  every count view is materialized; `reset.ts` loads `StateFilingPeriod`
  before any source that calls `data.agencies`; two `page_path` rows with
  the same `path`, one of them `aged_out`, make the refresh raise. PR #99's
  integration tests (`test/cli/database/site-page-views.integration.test.ts`,
  `site-public-counts.integration.test.ts`,
  `site-personnel-headline-assignment.integration.test.ts`) are rewritten to
  `refresh_site_projections(as_of)` and `page_path`.

[website]:

- `civic-record-coverage.spec.ts`: agency pages equal `selected_agency` as
  of `site_refresh.as_of`; "agency without current personnel is omitted
  from place navigation", "excluded former agencies remain in personnel
  history without links to ungenerated pages", and "multi-agency personnel
  history lives on the profile, not an agencies subpage" are rewritten to
  `selected_agency` and pass.
- `federal-parent-links.spec.ts`: every federal office has a page.
- `data-annotations.spec.ts`: remove `currentAssignmentSql` and
  `NO_PERSONNEL` tests; an annotation on an unreached related row shows
  without a link.
- `personnel-arrest-profiles.spec.ts`, `site-public-counts.spec.ts`,
  `civic-index.spec.ts`, `civil-cases.spec.ts`, `report-pages.spec.ts`,
  `employment-status.spec.ts`, and the queries in
  `data-annotations.spec.ts`, `federal-parent-links.spec.ts` and
  `civic-record-coverage.spec.ts`: read `site_*` views and `page_path`
  instead of `build_page_payload` and `end_date is null`.
- New: unreached related rows render as text on each record route; empty
  list routes and the `page/N/` past the last page are not built; each count equals its list;
  home placements with unreached `coverage_links` are hidden; agency current
  and former counts count each person once; an agency with only other-job cases has
  a `civil-cases/` page.
- `verify-redirect-coverage.test.mjs`: a removed page whose own
  `page_path` row is `aged_out` passes, entity page or list page; a
  removed `published` page fails; a URL with no row fails; a missing `page/2/` of a built list passes; a missing `watch/`
  page of an `aged_out` case passes; every failure is printed; a missing
  or malformed `.release/page-path.json` fails.
- `generate-redirect-map.test.mjs`: every redirect targets the path of a
  `published` row or a `watch/` page under one.
- `scripts/deploy-release-guard.test.mjs`: a failing
  `verify-refresh-unchanged.mjs` fails the build.
- `verify-refresh-unchanged.mjs` exits non-zero when
  `site_refresh.refreshed_at` differs from `.release/refreshed-at`.
- `/personnel/` lists only reached `personnel` with a `Current` row;
  `/find-records/data.json` holds reached rows only; a stored annotation
  link to an unreached page or to a `page/N/` URL has a null url.

## Verification

Before any reset, confirm no other worktree is mid-verification on the
shared database at `127.0.0.1:54322`.

1. [intake] `npm run validate`.
2. [intake] Enter the four `StateFilingPeriod` rows through the manual
   source's acquire (`MANUAL_KIND`, `MANUAL_RECORD`), then
   `npm run cli -- data reset --no-acquire`.
3. `select public.refresh_site_projections('2026-12-03');`, then check
   with SQL: Bastrop County Emergency Communications is not in
   `selected_agency('2026-12-03')`, is in `aged_out_agency('2026-12-03')`,
   and the `status` of its agency `page_path` row is `aged_out`; Bastrop County Sheriff's
   Office is selected; `loren-hansell-342089` has 2 `agency_personnel`
   rows; the `public.agency` rows in `reached_record` with `published`
   true equal `selected_agency('2026-12-03')`, and those with `published`
   false equal `aged_out_agency('2026-12-03')`.
4. [website] The first deploy's build and redirect steps ("Website
   changes") with `SITE_AS_OF=2026-12-03`, then `npm run validate`.
