## MODIFIED Requirements

### Requirement: Agency civil case counts include only the agency's own assignments

An agency page's civil-case count, Civil Cases tile and own case list SHALL include only cases linked to that agency's own assignments; a person's cases from assignments at other agencies SHALL NOT count for it. An agency page MAY show those other cases only in the separate section defined by `agency-staff-other-job-cases`, which has its own count. No page SHALL show a number that is the sum of the two counts.

#### Scenario: Person moved between agencies

- **WHEN** a person has a case linked to an assignment at agency A and also has an assignment at agency B
- **THEN** the case counts on agency A
- **AND** the case does not count on agency B
