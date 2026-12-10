> [Deployment folder routing](../../../docs/deployment-folder-routing.md) defines how a hostname selects a folder.

# Plan

This change records the shipped deploy model and adds four deltas: rebuilding a commit into its same folder, the release lifecycle, the route coverage requirement on `shared-redirects`, and redirect files in place of KVS redirect keys. The route coverage work below is done. Tasks are in `tasks.md`.

## Remaining work

Sections run in this order. Section 7 comes first, so the owner can test redirects on the PR's preview before merge.

1. Redirects (tasks 7.1-7.11). 7.1 proves the CloudFront fallback on the preview distribution with one file; the rest waits for it. Then: object names (7.2), page identity (7.3), the redirect build (7.4, 7.5), the coverage check (7.6), the router (7.7), deploy and promotion (7.8), documents (7.9), the live check script (7.10), and the full gate and preview run (7.11).
2. Rebuilding a commit (tasks 2.x): `src/lib/data-version.js`, `data-data-version` on every page, `release.json` as the completion marker, uploads that replace only build-owned prefixes, and no uploaded page data.
3. Lifecycle (tasks 4.x): remove `npm run deploy:delete`.
4. Documentation (tasks 5.x) and verification (tasks 6.x).

The preview label question (3.1) waits for the owner.

Before PR #58 merges: 7.0-7.11, 2.1-2.8, 5.x, 6.8, and the tasks `publish-release-news` task 6.3 requires. After the merge: 7.12, then 6.1, 6.3, 6.4, 6.7, 4.3 and 7.13.

## Redirect cutover

Run from the `main` folder after PR #58 merges (task 7.12). The same Terraform apply publishes `release-hosts`, so follow the preparation steps in `openspec/changes/release-hosts/verify.md` first.

1. Check what the cutover needs:
   - The Lambda concurrency limit (task 7.0) is 1,000 in every Region listed there.
   - The release `www` serves has `builds/<id>/data/dynamic.json` in the release data bucket, which the previous `scripts/promote.sh` requires for a rollback.
2. Apply the forms functions and the certificate. Read the plan before answering yes:

   ```bash
   TERRAFORM_APPROVED_DESTROYS=$'aws_acm_certificate.site\naws_acm_certificate_validation.site' PHASE=full \
     bash infrastructure/bootstrap-policeconduct/scripts/apply.sh \
     -target=aws_lambda_function.forms_api_prod \
     -target=aws_lambda_function.forms_api_preview \
     -target=aws_iam_role_policy.forms_lambda_permissions \
     -target=aws_iam_role_policy.forms_lambda_preview_permissions \
     -target=aws_acm_certificate_validation.site
   ```

   When the plan replaces the two `aws_route53_record.acm_validation` records, add their addresses as in `release-hosts/verify.md` step 7. The new forms function accepts submissions from the old and the new release (`publish-release-news` tasks 7.4a and 7.11). The old certificate is in use until step 4, so AWS may refuse to delete it; step 4 then deletes it.

3. Review the plan of the full apply: `bash infrastructure/bootstrap-policeconduct/scripts/apply.sh` and answer no at the approval prompt, with `TERRAFORM_APPROVED_DESTROYS` listing exactly the destroys both changes expect: `aws_cloudfront_function.preview_noindex` and those in `release-hosts/verify.md`. Then run `npm run deploy -- prod`: build, redirect check, upload, redirect write, promote. Until the promotion, `www` serves the old release and its redirects.
4. Apply at once: run the same command with the same `TERRAFORM_APPROVED_DESTROYS` and answer yes. Old URLs return 404 from the promotion until the apply finishes. Then run `release-hosts/verify.md` steps 9-11 and check the redirects on `www` (task 7.12). If the apply stops partway, fix the cause and rerun it, or go back as below.
5. To go back, from a worktree of the commit before the merge: promote the earlier release with that commit's `scripts/promote.sh`, then run the targeted apply in `openspec/changes/release-hosts/verify.md`, step 12. The previous router reads the `r:` keys, which are still in the store.
6. After the owner closes the rollback window, delete the `r:` keys in both stores and the old `current:*` keys in the preview store: list them with `aws cloudfront-keyvaluestore list-keys` (paged with `--next-token`) and delete with `update-keys` in batches of 50, reading a fresh ETag before each batch. Never delete `current`, `o:` (override) or `release:` (release news order) keys. Record the counts in `verify.md`.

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
