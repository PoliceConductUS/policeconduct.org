## ADDED Requirements

### Requirement: Findings stay listed for agencies without published pages

Annotations SHALL NOT change agency-page eligibility. When an agency has no `published` `page_path` row and therefore no public page, its stored findings SHALL remain in the central and source-authority annotation listings and CSV exports, each with the affected agency label, source ID, public value and explanation.

#### Scenario: Agency without a published page has a source finding

- **GIVEN** an agency with no `published` `page_path` row and a stored annotation attached to the Texas Commission on Law Enforcement (TCOLE)
- **WHEN** annotation pages are generated
- **THEN** the finding appears in the central and TCOLE listings and downloads
- **AND** no agency page is created merely because the finding exists

### Requirement: Annotation links follow published pages

An annotation SHALL show wherever its attachment row is shown, including on a related row that is not reached. It SHALL have a `data-annotations` route and a link only when its attachment row's own page has a `published` `page_path` row. A stored `data_annotation.links` url SHALL be shown only when its url before any `#` equals the `path` of a `published` `page_path` row.

#### Scenario: Annotation on an unreached related row

- **WHEN** an annotation is attached to an agency that is not reached and that agency shows as text on a reached person's page
- **THEN** the annotation shows there without a link

#### Scenario: Stored link to a page that is not built

- **WHEN** a stored annotation link points at an unreached page or at a `page/N/` URL
- **THEN** its url is null and no link renders

## MODIFIED Requirements

### Requirement: Preserve findings for locations without public pages

Location findings SHALL link to the exact database path only when that path has a `published` `page_path` row. Findings for locations without pages SHALL remain in the complete data-note index and CSV, retaining their label, source identity and explanation, with no link. Annotation presence SHALL NOT change location-page eligibility.

#### Scenario: Location without a generated page

- **WHEN** an annotated location has no `published` `page_path` row
- **THEN** its findings remain in the index and export with no link to a missing location page

## REMOVED Requirements

### Requirement: Preserve findings for agencies without public pages

**Reason**: Agency-page eligibility now comes from `page_path`, not current personnel.

**Migration**: See "Findings stay listed for agencies without published pages".

### Requirement: Annotations preserve the personnel publication switch

**Reason**: `NO_PERSONNEL` is deleted (owner decision); which personnel pages exist is decided by `page_path`.

**Migration**: Annotation links follow "Annotation links follow published pages".
