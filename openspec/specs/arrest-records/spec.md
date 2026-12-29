# arrest-records Specification

## Purpose

Keep the full agency arrest breakdown off agency pages while its presentation is deferred, and show personnel arrest counts with the correct unit for each share.

## Requirements

### Requirement: Agency arrest display is deferred

The agency page SHALL omit the full arrest breakdown display while its presentation is deferred. The personnel-and-agency beat map (capability `arrest-beat-maps`) SHALL be displayed independently. Agency arrest counts SHALL remain available in the data layer through the agency scope of `site_arrest_coverage` and `site_arrest_breakdown`, never as sums of personnel counts.

#### Scenario: Irving has an imported profile

- **WHEN** a visitor opens the Irving agency page
- **THEN** the page does not render the full arrest breakdown section
- **AND** related personnel arrest sections remain visible

### Requirement: Personnel profiles preserve current import count units

Personnel arrest sections SHALL render the `site_arrest_breakdown` dimensions `year`, `month`, `iso_week`, and `day_of_week` as count tables, and `hour`, `charge_level`, and `charge_literal` when the scope has rows in them. They SHALL NOT render the `source_district` dimension. `charge_level` and `charge_literal` SHALL each show `arrest_count`, `charge_row_count`, and `distinct_charge_record_count`. The display SHALL show the rows as stored and SHALL NOT add a row for a missing value.

#### Scenario: Imported charges have repeated rows

- **WHEN** a profile includes charge rows and distinct reported charge records
- **THEN** the display labels the different units and calculates shares against their respective totals in `site_arrest_coverage`
- **AND** each table uses the correct arrest, charge-row, or distinct reported charge-record denominator

#### Scenario: Charge text

- **WHEN** a scope has a `charge_literal` row whose `bucket` is "DRIVING WHILE INTOXI", with `arrest_count` 340, `charge_row_count` 507 and `distinct_charge_record_count` 342
- **THEN** the tables "Arrests by offense as recorded", "Charge rows by offense as recorded" and "Distinct reported charge records by offense" each have a row "DRIVING WHILE INTOXI", with 340, 507 and 342
- **AND** no row of those tables shows a charge code

#### Scenario: Income matching status

- **WHEN** an agency assignment has `income_band` rows
- **THEN** the display presents them as income ranges, as the personnel-arrest-income capability specifies

#### Scenario: Internal geography tables

- **WHEN** a scope has internal arrest-location matching rows (`beat_status`) or residential census tract rows (`residential_tract`)
- **THEN** the public display omits them

#### Scenario: Arrest beat codes

- **WHEN** a scope has arrest beat rows (`arrest_beat`)
- **THEN** the display presents them as named count maps, as the arrest-beat-maps capability specifies

#### Scenario: Other Unknown groups

- **WHEN** a booking has no value in a dimension, such as no arrest time
- **THEN** it is in no row of that dimension, and the display adds no Unknown row for it
- **AND** the section says "Source wording is kept as recorded." and does not contain the words "unknown groups"

### Requirement: Personnel arrest section wording

A personnel arrest section SHALL say that its counts are arrests where the officer was the arresting officer. It SHALL show a stored month as month and year, with the Month table's rows in the order of the stored value. It SHALL show the charge text of a `charge_literal` row as stored and SHALL show no charge code.

#### Scenario: Months as month and year

- **WHEN** a scope's stored `first_month` is `2020-01` and its `last_month` is `2026-04`
- **THEN** the section shows "Recorded months: January 2020 to April 2026"
- **AND** the Month table's row for the stored month `2020-01` reads "January 2020", and the rows are in the order of the stored months

#### Scenario: Section introduction

- **WHEN** a personnel arrest section is shown
- **THEN** it opens "These are recorded arrests where this officer was the arresting officer."

#### Scenario: No charge code

- **WHEN** a scope has `charge_literal` rows
- **THEN** each row of the three tables of charges by offense is labeled with the stored charge text, and no row shows a charge code
