## MODIFIED Requirements

### Requirement: Case links render as internal navigation

The report SHALL load each related case title and slug from the referenced case. When the case's `page_path` row is `published`, it SHALL render `/civil-cases/{slug}/` without a new-tab target or external-link indicator; otherwise it SHALL render the case title as text.

#### Scenario: Render a related case

- **WHEN** the report is displayed and the case is reached
- **THEN** its case link uses the referenced case title and current slug and opens in the same tab

#### Scenario: Related case is not reached

- **WHEN** the report is displayed and the case has no `published` `page_path` row
- **THEN** the case title renders as text with no link

#### Scenario: Case title or slug changes

- **WHEN** the referenced case title or slug changes
- **THEN** the report uses the new title or slug without editing its stored relationship
