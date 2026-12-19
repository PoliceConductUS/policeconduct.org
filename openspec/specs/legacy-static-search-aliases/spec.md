# legacy-static-search-aliases Specification

## Purpose

Preserve exact redirects for the verified legacy privacy and prosecutor URLs with and without trailing slashes.

## Requirements

### Requirement: Verified legacy static aliases preserve exact slash variants

Requests for `/privacy-policy` and `/privacy-policy/` SHALL redirect to `/legal-notice/privacy/`, and requests for `/partner/prosecutor` and `/partner/prosecutor/` SHALL redirect to `/partner/`.

#### Scenario: A legacy request omits its trailing slash

- **WHEN** `/privacy-policy` is requested
- **THEN** the redirect file that answers `/privacy-policy/` answers it with the same 301
