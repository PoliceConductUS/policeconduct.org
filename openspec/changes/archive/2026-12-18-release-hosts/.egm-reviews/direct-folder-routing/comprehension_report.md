# Comprehension Test

## What this proposes

Named preview and release hosts use their leftmost DNS label to select a folder in the preview or site bucket. Bare preview and `main.preview` share the production mirror in `main`. The production site still reads `current`, and redirects and HTML overrides apply within the selected folder. Preview publication updates that folder in place, and pull-request cleanup removes the associated public folder and routing rules.

## How the existing system works, per this document

The original preview router looked up a stored hostname selection before fetching anything from S3. A missing selection could return 404 even when the build existed. A later release-host proposal also relied on stored selections. The document describes production promotion through `current` and identifies existing behavior for path normalization, redirects, HTML overrides, and preview indexing protection.

## Findings

- The migration must say which build wins if bare preview and `main.preview` used different builds. The design now chooses the existing bare preview build.
- The resume and rollback order was missing. The design now requires successful checks before resumption and states how to restore the previous preview function.
- The apex canonical setting and examples of rejected paths needed explanation.
