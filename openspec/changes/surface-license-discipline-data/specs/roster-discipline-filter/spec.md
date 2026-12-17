## MODIFIED Requirements

### Requirement: Filter by discipline applying to personnel

Agency personnel rosters SHALL retain a person when the With adverse actions checkbox is selected if any license action on that person's licenses carries the label "Adverse Action", from any licensing authority, regardless of agency. The name filter SHALL continue to combine with the checkbox (intake `source-set-labels`, owner, 2026-12-13).

#### Scenario: Discipline has no agency attribution

- **WHEN** a roster person has a license action labeled "Adverse Action" and no assignment at this agency is linked to that license
- **THEN** selecting the checkbox retains that person

#### Scenario: Discipline is attributed elsewhere

- **WHEN** a roster person's only adverse action is on a license from another state
- **THEN** selecting the checkbox retains that person

#### Scenario: No discipline record

- **WHEN** a person has no license action labeled "Adverse Action"
- **THEN** selecting the checkbox hides that person

## ADDED Requirements

### Requirement: Roster person required

A roster row whose `agency_personnel.personnel_id` has no `personnel` row SHALL fail the build.

#### Scenario: Roster person missing

- **WHEN** a roster row's `agency_personnel.personnel_id` has no `personnel` row
- **THEN** the build fails and names the assignment

### Requirement: Adverse action counts come from intake views

The checkbox SHALL read each roster person's count from the intake view `site_assignment.person_adverse_action_count`. The page loader computes nothing.

#### Scenario: Count from the view

- **WHEN** `site_assignment.person_adverse_action_count` is above zero for a roster row
- **THEN** the checkbox retains that row
