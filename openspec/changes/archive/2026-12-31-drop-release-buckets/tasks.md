## 1. Site scripts

- [x] 1.1 `upload-release.sh` uploads `release.json` last to `<folder>/release.json` in the site bucket and takes no release data bucket
- [x] 1.2 `promote.sh` checks `<folder>/release.json`; `require-new-release-folder.sh` checks the site bucket only
- [x] 1.3 `deploy.sh`, `manage-release.mjs` and `terraform-outputs.mjs` drop the release data bucket; tests updated

## 2. Lambdas

- [x] 2.1 Forms API checks the release in the site bucket (production by `releaseId`, preview by host label and `commit`); tests updated
- [x] 2.2 Release API `release-snapshot` returns `releaseId` only; tests updated

## 3. Intake

- [x] 3.1 The daily search job reads and writes below a key prefix in the intake workspace bucket and stops checking the snapshot's bucket; tests updated
- [x] 3.2 `discover-news.yml` passes the bucket and prefix

## 4. Terraform

- [x] 4.1 Remove `aws_s3_bucket.release_data` with its policies and outputs; point both forms API functions and the release API at the site buckets
- [x] 4.2 Grant the `policeconduct-intake-news` role its prefix in the intake workspace bucket

## 5. Documents

- [x] 5.1 Update `README.md` and the `EGM.md` files beside the changed code

## 6. Verify and apply

- [x] 6.1 `npm run validate` passes in both repositories
- [x] 6.2a Copy `release.json` into the site folder of each production release that has one (four; `2c594baf` has none)
- [x] 6.2b Copy the two production daily search job files of `2c594baf`. The three preview data folders were not kept (owner, 2026-12-31: "old preview folders are not needed")
- [x] 6.3 Apply Terraform after reading the plan; both release data buckets are gone. Applied from this branch before the merge (owner, 2026-12-31: "yes, apply now")
- [x] 6.4 A preview deploy and a production promotion of the current release both succeed
