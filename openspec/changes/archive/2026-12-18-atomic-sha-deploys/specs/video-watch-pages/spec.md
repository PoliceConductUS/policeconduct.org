## MODIFIED Requirements

### Requirement: Legacy watch paths lead to corresponding videos

A redirect from an old watch path that `www` serves SHALL be carried forward while its watch page is in the build, and SHALL keep the stored video ID. No new redirect is made for an old watch path (owner decision, 2026-11-22).

#### Scenario: Existing parent slug alias has a video

- **WHEN** `www` serves a redirect from a retired parent slug's watch path to a watch page that the build still has
- **THEN** the redirect build carries it forward with the same target and stored video ID
