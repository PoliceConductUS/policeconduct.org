## MODIFIED Requirements

### Requirement: Personnel education and training

Courses MUST live only on the person's training page, titled "Training" in its title, breadcrumb and heading, the same label as the card (owner, 2026-12-22); the profile MUST NOT show courses or a course section (owner, 2026-12-22, replacing the five-course preview of 2026-12-19). Records on the training page MUST show the stored course name and supplied completion date, credits, sponsor and instructor. Zero credits MUST remain visible.

#### Scenario: Education present

- **WHEN** the person has recorded courses
- **THEN** the profile shows no courses and no course section, and the training page lists them (owner, 2026-12-22)

## ADDED Requirements

### Requirement: Training metric card

The profile MUST show a Training metric card labelled "Training", built like the Reports card with its accent and icon: the count from the `training` topic's `site_topic_page.record_count`, and a "View details" link to the training page. A profile with no `training` topic row MUST NOT show the card (owner, 2026-12-22).

#### Scenario: Training metric card

- **WHEN** the person has recorded courses and a published training page
- **THEN** the profile's Training metric card shows the training topic's record count and its "View details" link opens the training page (owner, 2026-12-22)

#### Scenario: Training page title

- **WHEN** a person has a training page
- **THEN** its title, breadcrumb and heading say "Training", the label of the profile's Training card (owner, 2026-12-22)

#### Scenario: No training topic

- **WHEN** the person has no `training` topic row
- **THEN** the profile shows no Training metric card (owner, 2026-12-22)

### Requirement: Training pages

The training page MUST list every recorded course of the person, newest dated first and undated last, 50 to a page. Page 1 MUST be at `/personnel/{slug}/training/` and later pages at `/personnel/{slug}/training/page/{n}/`. Each training page MUST load only its own courses (`limit`/`offset`); the profile MUST load at most one course.

#### Scenario: More than 50 courses

- **WHEN** a person has more than 100 recorded courses
- **THEN** the training pages show 50 courses each and the rest on the last page, and each course appears once

#### Scenario: Courses without a published training page

- **WHEN** a person has recorded courses and no published training page
- **THEN** the build fails

### Requirement: Profile section order

The personnel profile MUST show its sections in this order, leaving out those with no records: Agencies, Civil Cases, Licenses & certification, License history, Arrests, news coverage. Courses are not a profile section (owner, 2026-12-22).

#### Scenario: Officer with cases, licenses and courses

- **WHEN** a profile has civil cases, licenses and courses
- **THEN** Agencies comes first, then Civil Cases, then Licenses & certification, and no course section shows

## REMOVED Requirements

### Requirement: Compact course browsing

**Reason**: The course list moves from the profile to its own pages, 50 to a page. The owner decided on 2026-12-19 that it needs no search for now.

**Migration**: None. "Training pages" replaces it.
