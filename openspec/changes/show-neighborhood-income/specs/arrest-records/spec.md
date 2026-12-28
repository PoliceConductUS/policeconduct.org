## MODIFIED Requirements

### Requirement: Personnel profiles preserve current import count units

Personnel arrest sections SHALL render the `site_arrest_breakdown` dimensions `year`, `month`, `iso_week`, and `day_of_week` as count tables, and `hour`, `source_district`, `charge_code`, and `charge_level` when the scope has rows in them. `charge_code` and `charge_level` SHALL show `arrest_count`, `charge_row_count`, and `distinct_charge_record_count`. The display SHALL show the rows as stored and SHALL NOT add a row for a missing value.

#### Scenario: Imported charges have repeated rows

- **WHEN** a profile includes charge rows and distinct reported charge records
- **THEN** the display labels the different units and calculates shares against their respective totals in `site_arrest_coverage`
- **AND** each table uses the correct arrest, charge-row, or distinct reported charge-record denominator

#### Scenario: Income matching status is shown

- **WHEN** an agency assignment has `income_band` rows
- **THEN** the display presents them as income ranges, as the personnel-arrest-income capability specifies

#### Scenario: Internal matching data is present

- **WHEN** a scope has internal arrest-location matching rows (`beat_status`) or residential census tract rows (`residential_tract`)
- **THEN** the public display omits them

#### Scenario: Arrest beat codes are present

- **WHEN** a scope has arrest beat rows (`arrest_beat`)
- **THEN** the display presents them as named count maps, as the arrest-beat-maps capability specifies

#### Scenario: A count map has other Unknown groups

- **WHEN** a booking has no value in a dimension, such as no arrest time
- **THEN** it is in no row of that dimension, and the display adds no Unknown row for it
