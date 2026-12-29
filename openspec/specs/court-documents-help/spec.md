# court-documents-help Specification

## Purpose

Define the court documents help page: its content, its outbound links, the links that lead to it, and that it states no fee amounts.

## Requirements

### Requirement: Court documents help page

The site MUST publish `/help-center/court-documents/` with the heading "Help Us Get Court Documents". The page MUST explain what a complaint is, why some are missing, what RECAP does and where to get it, how to get a missing complaint, what PACER costs and how to donate.

#### Scenario: Visitor opens the page

- **WHEN** a visitor opens `/help-center/court-documents/`
- **THEN** the page shows the heading and the sections "What is a complaint?", "Why some complaints are missing", "Share what you buy: install RECAP", "Get a missing complaint", "What it costs" and "Prefer to give money?"

### Requirement: Outbound links of the court documents page

The page MUST link to `https://free.law/recap/`, `https://www.courtlistener.com/`, `https://pacer.uscourts.gov/register-account`, `https://pacer.uscourts.gov/pacer-pricing-how-fees-work` and `/donate/`. Each external link MUST open in a new tab with `rel="noopener noreferrer"`, visible text that ends "(external)" and an `aria-label` that ends "(external link, opens in a new tab)". The `/donate/` link MUST open in the same tab.

#### Scenario: External links

- **WHEN** the page is built
- **THEN** it links to all five addresses; each of the four external links has `target="_blank"`, `rel="noopener noreferrer"`, visible text that ends "(external)" and an `aria-label` that ends "(external link, opens in a new tab)"; and the `/donate/` link has no `target`

### Requirement: No fee amounts or verification claims

The page MUST NOT state a fee amount and MUST NOT say that documents are checked or verified.

#### Scenario: Page text

- **WHEN** the page is built
- **THEN** its main content has no "$" and no "cents", and `scripts/public-claims.test.mjs` finds no verification claim on it

### Requirement: Links to the court documents page

The Help Center's quick links table MUST have a row that links to `/help-center/court-documents/`. The footer's Support list MUST have the link "Court documents" to `/help-center/court-documents/` as the next item after "Help center". A case page whose complaint copy is missing MUST link to it.

#### Scenario: Help Center

- **WHEN** a visitor opens `/help-center/`
- **THEN** the quick links table has the row "Help get court documents" with the link "Learn how to get a missing complaint" to `/help-center/court-documents/`

#### Scenario: Footer

- **WHEN** any page is shown
- **THEN** the footer's Support list has "Court documents", linking to `/help-center/court-documents/`, as the next item after "Help center"

#### Scenario: Case without a complaint copy

- **WHEN** a case page's complaint summary is unavailable with the reason `missing_copy`
- **THEN** it shows the link "Learn how you can help us get this complaint" to `/help-center/court-documents/`, before the donation sentence

#### Scenario: Case summary unavailable for another reason

- **WHEN** a case page's complaint summary is unavailable for another reason
- **THEN** it does not link to `/help-center/court-documents/`, and it still shows the donation link
