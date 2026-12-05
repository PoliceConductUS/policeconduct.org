## ADDED Requirements

### Requirement: Report pages exist for reached reports

A report page and its `watch/{videoId}/` pages SHALL be built exactly when the report's `page_path` row is `published`. The page SHALL show every related `review_personnel` row with its person and agency, every `review_links` row with its case, and its location breadcrumb; each related row SHALL be a link when its `page_path` row is `published` and text otherwise.

#### Scenario: Report naming an officer at an unselected agency

- **WHEN** a reached report names a second officer whose agency is not reached
- **THEN** that officer and agency show as text

#### Scenario: Report at a place with no page

- **WHEN** a reached report's place has no `page_path` row
- **THEN** the report keeps its stored path and the place shows as text in its breadcrumb
