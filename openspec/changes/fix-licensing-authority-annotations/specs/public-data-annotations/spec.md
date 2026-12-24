## ADDED Requirements

### Requirement: Record pages show annotation label and message only

A record page is the public page of the record named by an annotation's `record_url`. A record page SHALL show each annotation whose `record_url` is that page, with only its label and message. When `record_url` is a data-annotations listing, the annotation appears on no record page. A record page SHALL NOT show an annotation's field name, reported value, replacement value, source provider, source record ID or evidence; the data-annotations listings and their CSV downloads keep them.

#### Scenario: Record page omits annotation evidence and source values

- **WHEN** a warning or error annotation supplies evidence
- **THEN** its record page SHALL show the annotation's label and message and SHALL NOT show the evidence, the reported value or the source record ID
- **AND** the data-annotations listing and CSV SHALL keep that evidence, reported value and source record ID, as "One public annotation index" and "Complete filtered CSV download" require

### Requirement: Annotation labels

The label SHALL be "Warning" for a warning, "Data error" for an error and "Correction" for a correction. Every annotation is the site's own, so no label SHALL say "our" or "ours". The site SHALL NOT choose a label by matching message text.

#### Scenario: Labels do not say whose annotation it is

- **WHEN** a warning or correction annotation is shown with a label
- **THEN** the label SHALL be "Warning" or "Correction", not "Our warning" or "Our correction"

#### Scenario: Excluded record annotation

- **WHEN** an `excluded_records` annotation is shown on a record page
- **THEN** the page SHALL show the label for its type and its message
- **AND** the page SHALL NOT show the field name `excluded_records` or the annotation's JSON value

### Requirement: Annotation messages come from message codes

The message SHALL be the `message` of the `data_annotation_message` row that the annotation's `message_code` names, shown as stored. The site SHALL NOT rewrite a message or match its text. Message wording is intake's: intake's change `supply-site-display-data` (requirement "Public messages hold no internal identifiers") requires each message to tell a reader what is wrong and with which value.

#### Scenario: The message comes from its message code

- **WHEN** an annotation has `message_code` `excluded_duplicate`
- **THEN** every page and CSV that shows the annotation SHALL show the `message` stored for `excluded_duplicate`, unchanged

#### Scenario: Message table or code is missing

- **WHEN** `data_annotation.message_code` or `data_annotation_message` does not exist, or an annotation's code has no `data_annotation_message` row
- **THEN** the build SHALL fail and name the missing table, column or code

### Requirement: Annotated dates show without calculated tenure

The site SHALL display reported dates without calculated tenure totals or assignment durations. An unparseable annotated date SHALL display its original literal value without treating an empty typed end date as current employment.

#### Scenario: Negative tenure

- **WHEN** the supplied dates produce a duration of minus 12 days
- **THEN** the page SHALL show the supplied dates and the end-before-start error without a calculated duration

#### Scenario: Long tenure

- **WHEN** the supplied dates produce 125 years
- **THEN** the page SHALL show the supplied dates and the unusual-duration warning, without a calculated duration

### Requirement: Agencies without public pages keep their annotations without a link

Annotations SHALL NOT change agency-page eligibility. When an agency has no public page (no `published` `page_path` row of page type `agency`), its annotations SHALL stay in the central annotation listing and CSV. Each entry SHALL keep the agency's label, source record ID, public value and explanation, and SHALL have an empty `record_url`. The site SHALL NOT send such an entry to another page.

#### Scenario: Agency without a public page has an annotation

- **GIVEN** an agency with no `published` `page_path` row and an active annotation whose record is that agency
- **WHEN** annotation pages are generated
- **THEN** the annotation appears in the central listing and download with no record link
- **AND** no agency page is created because the annotation exists

#### Scenario: Required annotation data is missing

- **WHEN** an annotation's attachment (`site_annotation.entity_kind` and `entity_id`) or the label of the record it is attached to is empty
- **THEN** collection SHALL fail and name the missing field, rather than discard the annotation or invent a record URL

### Requirement: Annotations about a person link only to a published page

Every annotation SHALL stay in the central and authority listings and CSV downloads. An annotation that intake attaches to a person SHALL show on that person's own page, and SHALL have a `record_url` only when that person's own page has a `published` `page_path` row; otherwise `record_url` is empty.

#### Scenario: Annotation about a person with no published page

- **WHEN** an annotation's record is a `License` of a person whose page has no `published` `page_path` row
- **THEN** the annotation appears in the listings and CSV with an empty `record_url`
- **AND** annotation listing routes are excluded from search indexes and the sitemap

## MODIFIED Requirements

### Requirement: Licensing authority annotation subpage

Each licensing-authority page SHALL link to a paginated annotations subpage listing the annotations attached to that authority, as "Annotations attach to one licensing authority" defines. The subpage SHALL share the central index's entries, type filtering and full-result CSV downloads. The licensing-authority page SHALL NOT list annotations itself.

#### Scenario: Authority without findings

- **WHEN** an authority has no annotations in the current build
- **THEN** its subpage SHALL display an empty result state and its CSV SHALL contain the header without fabricated entries

#### Scenario: Annotations attached to the authority

- **WHEN** annotations are attached to an authority
- **THEN** the licensing-authority page SHALL list none of them and SHALL link to the subpage
- **AND** the subpage SHALL list them 50 per page, with page links when there are more than 50, type filters and a CSV of all matching annotations

#### Scenario: Index links authority annotations to the subpage

- **WHEN** an annotation's record is a licensing authority, or an authority license whose `licensing_authority_id` names that authority
- **THEN** its index entry and CSV `record_url` SHALL be that authority's `licensing-authority/data-annotations/` page

#### Scenario: The site shows the stored link

- **WHEN** `public.site_annotation` holds a `record_url` for an annotation
- **THEN** the index entry and CSV SHALL carry that `record_url` unchanged
- **AND** the site SHALL NOT build an annotation link from a page path, a record kind or a suffix

### Requirement: Annotations attach to one licensing authority

An annotation is attached to a licensing authority when `public.site_annotation` gives it `entity_kind` `LicensingAuthority` and that authority's ID as `entity_id`. Intake decides and stores the attachment (intake change `supply-site-display-data`, design D11). An authority's subpage SHALL list every annotation attached to it and no other annotation. The site SHALL read only that stored attachment.

#### Scenario: Authority data spans record types

- **WHEN** annotations on records of more than one kind are attached to an authority
- **THEN** the authority's subpage SHALL include all of them
- **AND** annotations attached to another authority SHALL NOT appear on it
- **AND** listings and CSV downloads SHALL show each annotation's source namespace as the source provider, because data sources are not separate records yet

#### Scenario: Annotation about a person

- **WHEN** intake attaches an annotation to a person, because its record is a person or a record linked to one person such as a `LicenseAction`
- **THEN** no authority's subpage SHALL list the annotation
- **AND** the central index and CSV SHALL list it, with the person's page as `record_url` when that page has a `published` `page_path` row, and an empty `record_url` when it does not

#### Scenario: Attachment is not inferred

- **WHEN** an annotation names a source namespace, or its record is a person employed by an agency or holding a license from an authority
- **THEN** none of those facts, nor any other, SHALL decide which authority's subpage lists the annotation

#### Scenario: Agency annotation

- **WHEN** intake attaches an annotation to an agency
- **THEN** no authority's subpage SHALL list it, and the central index and CSV SHALL list it

#### Scenario: Attachment view is missing

- **WHEN** `public.site_annotation`, or its `entity_kind` or `entity_id` column, does not exist in the database
- **THEN** the build SHALL fail and name the missing view or column

### Requirement: Publish applied correction provenance

Central and authority listings, type filters and CSV downloads SHALL include correction annotations alongside warnings and errors. Listing and CSV correction entries SHALL show original and replacement values, the site's explanation and evidence when supplied without attributing the site's override to the source provider. Record pages SHALL show a correction annotation's label and message only, and SHALL NOT show its original or replacement values. Multiple types on a field SHALL remain visible.

#### Scenario: Corrected address still has a warning

- **WHEN** an address has an applied correction and its effective value triggers a warning
- **THEN** the record page SHALL show both annotations' labels and messages, and the listings SHALL show both entries
- **AND** the download SHALL include both
- **AND** filtering to correction SHALL return its original value, replacement value, explanation and supplied evidence

### Requirement: Public annotations omit internal identifiers

The index and CSV SHALL show source record IDs but SHALL NOT expose canonical reference values. Record pages SHALL show neither. For an annotation on a field that holds an internal reference (`id`, or a name ending in `_id` that does not start with `source_`), such as an administrative-area correction on `location_path_id`, the index and CSV SHALL leave the reported and replacement values empty and SHALL omit internal reference keys from evidence. Internal audit records SHALL remain intact.

#### Scenario: Administrative area correction

- **WHEN** an annotation corrects an internal location reference
- **THEN** the index and CSV show its message and source record ID, and the record page shows its label and message
- **AND** canonical values and internal reference evidence keys are omitted from public displays and CSV

### Requirement: Annotation listings remain discoverable without search indexing

The footer SHALL link to "Data annotations" under Data and methods. Global and licensing-authority annotation listings, including source filters, type filters and pagination, SHALL use `noindex,follow`, SHALL be excluded from on-site search, and SHALL be omitted from the sitemap.

#### Scenario: Browse annotations from the footer

- **WHEN** a visitor follows the "Data annotations" footer link
- **THEN** the global annotation listing remains browsable with pagination and filters

### Requirement: Preserve findings for locations without public pages

Location annotations SHALL link to the exact database path only when that path is a `published` `page_path` row. Annotations on locations without pages SHALL stay in the central annotation listing and CSV, keeping their label, source identity and explanation, with an empty `record_url`. Annotation presence SHALL NOT change location-page eligibility.

#### Scenario: Location without a generated page

- **WHEN** an annotated location has no `published` `page_path` row
- **THEN** its annotations stay in the listing and export with no record link instead of a link to a missing location page

## REMOVED Requirements

### Requirement: Show findings where reported data appears

**Reason**: Record pages no longer show source-reported values, source record IDs or evidence beside an annotation. Its scenario "Warning or error includes evidence" required the opposite. Its rule that record pages distinguish "our" warning, error or correction from the provider's data is also dropped: every annotation is the site's own, record pages no longer show the provider's value beside it, and annotations appear in a separate region.

**Migration**: Replaced by "Record pages show annotation label and message only" and "Annotated dates show without calculated tenure". The reported value, source record ID and evidence stay on the data-annotations listings and CSV.

### Requirement: Preserve findings for agencies without public pages

**Reason**: Agency annotations no longer link to an authority's listing. The site picked that authority from the source namespace, which the owner ruled out on 2026-11-22 (`2445cd6`).

**Migration**: Replaced by "Agencies without public pages keep their annotations without a link".

### Requirement: Annotations preserve the personnel publication switch

**Reason**: The owner ruled on 2026-11-22 that annotations about a person are no longer omitted (`cc0c973`), and the site no longer has a switch that hides personnel pages.

**Migration**: Replaced by "Annotations about a person link only to a published page".
