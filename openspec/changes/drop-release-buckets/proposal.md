## Why

The site has two buckets that serve nothing: `policeconduct-prod-release-<account>` and `policeconduct-preview-release-<account>`. Each production release stores one 102-byte file there, `builds/<commit>/build/release.json`. The owner directed on 2026-12-30: "drop the two buckets, move the state into the existing buckets", and approved the plan below the same day.

## What Changes

- `release.json` moves into the folder the release is served from, in the site bucket: `<commit>/release.json` for production and `<host label>/release.json` for preview. It stays the last file a deploy uploads and stays the completion marker.
- `release.json` becomes readable by anyone at `/release.json`. It holds `commit`, `branch`, `pr` and `dataVersion`. The commit and data version are already on every page as `data-release-id` and `data-data-version`.
- `scripts/upload-release.sh`, `scripts/promote.sh`, `scripts/require-new-release-folder.sh`, `scripts/deploy.sh`, `scripts/manage-release.mjs` and `scripts/terraform-outputs.mjs` stop using a release data bucket.
- The forms API checks a submission's `releaseId` against the site bucket: `<releaseId>/release.json` in production, and the `commit` in `<host label>/release.json` in preview. The result is only logged, as today.
- The release API's `release-snapshot` answer returns `releaseId` only.
- The daily search job (`sources daily com/serpapi/landing-page-search` in the intake repository) keeps its private files in the intake workspace bucket, under `production/` or `preview/`. Its keys keep their shape below that prefix: `builds/<commit>/data/...` and `com/serpapi/landing-page-search/...`. The job is not scheduled yet (intake issue 112).
- Terraform removes both release data buckets, their policies and their outputs, and grants the `policeconduct-intake-news` role its prefix in the intake workspace bucket.
- **BREAKING**: a release deployed before this change is promotable only after its `release.json` is copied into its site folder. The change copies it for the five production releases.

## Moving What Exists

- Production: copy `builds/<commit>/build/release.json` to `<commit>/release.json` in the site bucket for each release that has one: four of the five. Release `2c594baf` has no `release.json`; it holds two daily search job files, which go to `production/daily-search/builds/<commit>/data/` in the intake workspace bucket.
- Preview: the three `builds/<commit>/data/` folders are not kept (owner, 2026-12-31). They held one empty placeholder file per page, written by preview deploys before 2026-12-16.
- Then empty both release data buckets, every object version included, and let Terraform destroy them.

## Alternatives Considered

- Keep `release.json` private in the intake workspace bucket. Rejected by the owner on 2026-12-30 in favour of the site folder.
- Keep both buckets. Rejected by the owner on 2026-12-30.

## Impact

- policeconduct.org: the scripts above and their tests, `infrastructure/bootstrap-policeconduct/release.tf` and `main.tf`, `infrastructure/intake-workspace/main.tf`, the `forms-api` and `release-api` Lambdas, `README.md`, the `EGM.md` files beside the changed code, and the `deploy-hosting` spec.
- intake: `sources/com/serpapi/landing-page-search/storage.ts` and `daily.ts` read a key prefix and stop checking the snapshot's bucket; `.github/workflows/discover-news.yml` passes the prefix.
- AWS: two buckets destroyed; both forms API functions and the release API function updated.

## Risks

- A deploy running while the change is applied could write its marker to a bucket that is about to be removed. Apply only while no deploy runs.
- The intake workspace bucket keeps every object version and forbids deletes by its operator roles. Daily search job files stored there are kept the same way.
