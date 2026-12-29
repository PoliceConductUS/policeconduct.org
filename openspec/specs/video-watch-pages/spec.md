# video-watch-pages Specification

## Purpose

Provide watch pages for videos linked to reports and civil cases under their stored link IDs, and lead legacy watch paths to the corresponding videos.

## Requirements

### Requirement: Stored video relationship identity is preserved

The site SHALL generate watch pages for supported videos linked to reports and civil cases. Each watch URL SHALL use the existing canonical parent path followed by `watch/{stored-link-id}/`. Route rendering SHALL reload the parent by its exact stored slug, require the requested link ID to belong to that parent, and fail on a mismatched canonical path or missing link. Static path enumeration SHALL pass params only.

#### Scenario: Published watch page is restored

- **WHEN** an original video relationship exists on a report or civil case
- **THEN** its watch page embeds the source video and retains the original relationship ID
- **AND** it provides parent and source links and VideoObject metadata

#### Scenario: Requested link belongs to another record

- **WHEN** the requested video ID does not belong to the exact parent record or is not a supported video
- **THEN** rendering fails loudly

### Requirement: Legacy watch paths lead to corresponding videos

A redirect from an old watch path that `www` serves SHALL be carried forward while its watch page is in the build, and SHALL keep the stored video ID. No new redirect is made for an old watch path (owner decision, 2026-11-22).

#### Scenario: Existing parent slug alias has a video

- **WHEN** `www` serves a redirect from a retired parent slug's watch path to a watch page that the build still has
- **THEN** the redirect build carries it forward with the same target and stored video ID
