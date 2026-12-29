> [Deployment folder routing](../../../docs/deployment-folder-routing.md) defines how a hostname selects a folder.

# Plan

This change records the shipped deploy model and adds five deltas: one folder per PR or release, production deploys only to a new folder (owner decision, 2026-12-18, replacing rebuilds into the same folder), the release lifecycle, the route coverage requirement on `shared-redirects`, and redirect files in place of KVS redirect keys. The route coverage work below is done. Tasks are in `tasks.md`.

## Remaining work

Sections run in this order. Section 7 comes first, so the owner can test redirects on the PR's preview before merge.

1. One folder and redirects (tasks 7.1-7.11). Left: the preview apply and the live checks (7.1, 7.11).
2. Rebuilding a commit (tasks 2.x): `src/lib/data-version.js`, `data-data-version` on every page, `release.json` as the completion marker, and no uploaded page data.
3. Lifecycle (tasks 4.x): remove `npm run deploy:delete`.
4. Documentation (tasks 5.x) and verification (tasks 6.x).

The preview label question (3.1) waits for the owner.

Before PR #58 merges: 7.1-7.11, 2.1-2.8, 5.x, 6.8, and the tasks `publish-release-news` task 6.3 requires. After the merge: 7.12, then 6.1, 6.3, 6.4, 6.7 and 7.13.

## Cutover

Run from the `main` folder after PR #58 merges (task 7.12). The same Terraform apply publishes `release-hosts`, so follow the preparation steps in `openspec/changes/release-hosts/verify.md` first. `<live>` is the release the production `current` key names. No step leaves `www` without pages or redirects.

1. Apply the forms functions and the certificate. Read the plan before answering yes:

   ```bash
   TERRAFORM_APPROVED_DESTROYS=$'aws_acm_certificate.site\naws_acm_certificate_validation.site' PHASE=full \
     bash infrastructure/bootstrap-policeconduct/scripts/apply.sh \
     -target=aws_lambda_function.forms_api_prod \
     -target=aws_lambda_function.forms_api_preview \
     -target=aws_iam_role_policy.forms_lambda_permissions \
     -target=aws_iam_role_policy.forms_lambda_preview_permissions \
     -target=aws_acm_certificate_validation.site
   ```

   When the plan replaces the two `aws_route53_record.acm_validation` records, add their addresses as in `release-hosts/verify.md` step 7. The new forms function accepts submissions from the old and the new release (`publish-release-news` tasks 7.4a and 7.11). The old certificate is in use until step 3, so AWS may refuse to delete it; step 3 then deletes it.

2. Put the live release in the new layout, beside its `build/` folder. Nothing reads these files yet:
   - `aws s3 sync s3://<bucket>/<live>/build/ s3://<bucket>/<live>/ --exclude _redirect-map.json`. The copy stays inside S3 and keeps each file's metadata.
   - Write a redirect file for each exact entry of `<live>/build/_redirect-map.json` whose old path is not a page in `<live>/build/`, with `writeRedirects()` of `scripts/build-redirects.mjs`. Wildcard entries are dropped (owner decision, 2026-11-22).
   - Compare the two lists of keys. Every page in `<live>/build/` must be in `<live>/`.
3. Apply the rest: `bash infrastructure/bootstrap-policeconduct/scripts/apply.sh`, with `TERRAFORM_APPROVED_DESTROYS` listing exactly the destroys in `release-hosts/verify.md`. `www` serves the same release through the new router. Run `release-hosts/verify.md` steps 9-11. Check 50 pages of the sitemap and 50 redirects on `www`. If a check fails, go back as in step 5.
4. Run `npm run deploy -- prod`: build, redirect check, upload, redirect write, promote. Then run the live check of task 7.12.
5. To go back before step 4, run the targeted apply in `openspec/changes/release-hosts/verify.md`, step 12, from a worktree of the commit before the merge. The previous router reads `<live>/build/` and the `r:` keys, which are still there. After step 4, also set `current` to `<live>`.
6. After the owner closes the rollback window, delete `<live>/build/` and the `r:` keys in the production store: list them with `aws cloudfront-keyvaluestore list-keys` (paged with `--next-token`) and delete with `update-keys` in batches of 50, reading a fresh ETag before each batch. Only `current` stays. Record the counts in `verify.md`.

## Route coverage adjustment (done)

Design.md "Route coverage" replaces part of this: an excluded path gets no redirect, and retiring a redirect is permanent once a release without it is promoted.

This follow-up implemented the owner's September 20, 2026 rule change (approved by the owner in conversation; no written record).

### Outcome and design

Every prior URL must exist, redirect to a terminal current route, or have an exact path and reason in the committed `route-absences.json` list. Absence permits the existing 404 response; it does not declare permanent retirement or promise a return date. The list is release metadata, not a source of personnel identity. Current routes and valid redirects take precedence when a profile returns.

The October 9, 2026 follow-up (approved by the owner in conversation; no written record) excludes empty state pages. Record only exact published state roots and legacy state collection URLs after checking that their states have no current agency assignments, reports, or civil cases. Federal roots and individual record URLs are outside this decision.

The owner approved explicit accounting rather than blanket exemptions or forced redirects. No production paths will be invented or inferred from a missing row.

### Implementation

- [x] Add executable fixture tests for accounted and unaccounted gaps, returning profiles, exact path scope, invalid entries, and redirect integrity.
- [x] Read the explicit absence list in the existing checker and report 404 allowances separately from redirects. Update unresolved generator wording.
- [x] Update the deployment specification and document list maintenance.
- [x] Run focused tests and the aggregate validation gate; record limitations.

### Deployment guard follow-up

`npm run deploy -- <environment>` (with and without `--skip-build`) runs the strict redirect coverage check after the build and before the upload script. Task 7.8 moves the check into the redirect build. This changes no route policy or data.

- [x] Reproduce missing deployment checks with isolated executable shell fixtures.
- [x] Gate the deploy command and include fixtures in `test:redirects`.
- [x] Verify failure blocks all cloud calls and successful coverage follows the build and precedes publication.
