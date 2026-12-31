## 1. Site scripts

- [ ] 1.1 `upload-release.sh` uploads `release.json` last to `<folder>/release.json` in the site bucket and takes no release data bucket
- [ ] 1.2 `promote.sh` checks `<folder>/release.json`; `require-new-release-folder.sh` checks the site bucket only
- [ ] 1.3 `deploy.sh`, `manage-release.mjs` and `terraform-outputs.mjs` drop the release data bucket; tests updated

## 2. Lambdas

- [ ] 2.1 Forms API checks the release in the site bucket (production by `releaseId`, preview by host label and `commit`); tests updated
- [ ] 2.2 Release API `release-snapshot` returns `releaseId` only; tests updated

## 3. Intake

- [ ] 3.1 The daily search job reads and writes below a key prefix in the intake workspace bucket and stops checking the snapshot's bucket; tests updated
- [ ] 3.2 `discover-news.yml` passes the bucket and prefix

## 4. Terraform

- [ ] 4.1 Remove `aws_s3_bucket.release_data` with its policies and outputs; point both forms API functions and the release API at the site buckets
- [ ] 4.2 Grant the `policeconduct-intake-news` role its prefix in the intake workspace bucket

## 5. Documents

- [ ] 5.1 Update `README.md` and the `EGM.md` files beside the changed code

## 6. Verify and apply

- [ ] 6.1 `npm run validate` passes in both repositories
- [ ] 6.2 Copy `release.json` for the five production releases and the three preview data folders
- [ ] 6.3 Apply Terraform from `main` after reading the plan; both release data buckets are gone
- [ ] 6.4 A preview deploy and a production promotion of the current release both succeed
