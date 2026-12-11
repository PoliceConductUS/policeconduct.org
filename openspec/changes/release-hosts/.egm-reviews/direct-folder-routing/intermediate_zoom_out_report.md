# Intermediate Zoom Out Review

An independent reviewer checked the revised design. Exact hostname labels still select folders without a lookup index.

- **Migration blocker resolved in the plan.** Staging a label could overwrite a legacy source folder or key namespace that happens to have the same name. Require an overlap inventory before staging and an independently restorable snapshot for a differing overlap.
- **Follow-up documented.** Retire obsolete preview keys after the rollback window and after confirming that their namespaces do not belong to live folders.

- **Rollback blocker resolved in the plan.** Reverting only the router would leave the publishers and PR cleanup using an incompatible layout. Roll back the router, both publishing entry points, and cleanup together before resuming.
