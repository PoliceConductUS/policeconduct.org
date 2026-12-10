> [Deployment folder routing](../../../docs/deployment-folder-routing.md) defines how a hostname selects a folder.

# Plan

This change records the shipped deploy model and adds four deltas: rebuilding a commit into its same folder, the release lifecycle, the route coverage requirement on `shared-redirects`, and redirect files in place of KVS redirect keys. The route coverage work below is done. Tasks are in `tasks.md`.

## Remaining work

Sections run in this order. Section 7 comes first, so the owner can test redirects on the PR's preview before merge.

1. Redirects (tasks 7.1-7.11). 7.1 proves the CloudFront fallback on the preview distribution with one file; the rest waits for it. Then: object names (7.2), page identity (7.3), the redirect build (7.4, 7.5), the coverage check (7.6), the router (7.7), deploy and promotion (7.8), documents (7.9), the preview run (7.10) and the full gate (7.11).
2. Rebuilding a commit (tasks 2.x): `src/lib/data-version.js`, `data-data-version` on every page, `release.json` as the completion marker, uploads that replace only build-owned prefixes, and no uploaded page data.
3. Lifecycle (tasks 4.x): remove `npm run deploy:delete`.
4. Documentation (tasks 5.x) and verification (tasks 6.x).

The preview label question (3.1) waits for the owner.

## Redirect cutover

Run from the `main` folder after PR #58 merges (task 7.12). The same Terraform apply publishes `release-hosts`, so follow the preparation steps in `openspec/changes/release-hosts/verify.md` first.

1. Read the plan, then apply: `bash infrastructure/bootstrap-policeconduct/scripts/apply.sh`, with `TERRAFORM_APPROVED_DESTROYS` listing exactly the destroys both changes expect: `aws_cloudfront_function.preview_noindex` (unless the preview apply in 7.1 already removed it) and those in `release-hosts/verify.md`. From here until step 2 ends, the release `www` serves has no redirect files and its old URLs return 404.
2. Run `npm run deploy -- prod`. It uploads the release, runs the redirect build and promotes.
3. Check the redirects on `www` (task 7.13).
4. To go back: promote the earlier release and apply the previous Terraform revision. The previous router reads the `r:` keys, which are still in the store.
5. After the owner closes the rollback window, delete the `r:` keys in both stores and the old `current:*` keys in the preview store: list them with `aws cloudfront-keyvaluestore list-keys` (paged with `--next-token`) and delete with `update-keys` in batches of 50, reading a fresh ETag before each batch. Never delete `current`, `o:` or `release:` keys. Record the counts in `verify.md`.

## Route coverage adjustment (done)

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
