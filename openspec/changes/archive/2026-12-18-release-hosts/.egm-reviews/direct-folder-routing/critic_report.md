# Design Critique

Independent design, structure and style reviewers found the following.

- **Blocker resolved in design.** Added the evaluated alternatives and trade-offs for immutable preview builds with selectors and a short-SHA release index.
- **Major documented.** Exact folder serving makes eligible S3 objects visible as uploaded. The design requires a release inventory and keeps unpublished objects outside served prefixes.
- **Major documented.** In-place preview writes require coordinated upload and cleanup. The design states the retry behavior and redirect capacity limit.
- **Major resolved in design.** Defined static and API boundaries, bare release and preview behavior, indexing, and shared error handling.
- **Precision edits applied.** Defined which hostname label is used, the apex canonical setting, rejected path examples, and the ordering of redirect and override lookups.
