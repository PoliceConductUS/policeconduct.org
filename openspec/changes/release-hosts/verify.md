# Verification: release-hosts

## Head

- Validated head: `84eb4f3` on branch `ddl-openspec`. Worktree clean when `npm run validate` ran. This file is the only later commit.
- Runtime: Node 26.13.1 (`mise.toml`). `npm ci` ran in this worktree before validation; `npm ls` reports no missing, invalid or extraneous packages.
- Environment: `DATABASE_URL` pointing at the shared local database (127.0.0.1:54322). No reset, no data load.

## Commits

| Commit    | Scope                                                                                      |
| --------- | ------------------------------------------------------------------------------------------ |
| `3a1a799` | Forms API: `FORMS_ORIGIN_ENVIRONMENT` per function; production accepts `<folder>.release`  |
| `f8a33c3` | Sentry off on release hosts (`isReleaseHost`); analytics and Sentry e2e on release origins |
| `a19c623` | Deploy tests: production deploys run without `_PREVIEW` outputs                            |
| `e598b90` | EGM docs and README: bare hosts 404, production-only deploys, forms origins, release hosts |
| `d559912` | Change artifacts reconciled with the routing doc (`docs/deployment-folder-routing.md`)     |
| `84eb4f3` | Long OpenSpec requirements split; `validate:openspec` has no warnings and no info          |

## Test first

- Forms API (tasks 5.1-5.6): the three new tests in `index.test.mjs` (origins allowed per environment, origins refused per environment, missing or unknown `FORMS_ORIGIN_ENVIRONMENT` rejects OPTIONS, POST and GET) failed against the old `pr-N`-only rule, then passed. `test:lambda` reports 50 pass; c8 covers every new line in `index.mjs`.
- Deploy check (task 5.5): the four new `deploy-forms-api.test.mjs` scenarios (origin setting missing or wrong, for preview and for production) failed before the `jq` check existed, then passed.
- Release-host test (task 6.2): `scripts/release-host.test.mjs` failed on the missing module, then passed after `src/lib/client/release-host.js` was added.
- Sentry (tasks 6.4-6.6): `forms-submit.spec.mjs` "feedback › release host has no Sentry" failed against the old `sentry.client.config.ts`, then passed. "feedback › www keeps Sentry" passed before and after.
- Guard test (task 3.1): `deploy-release-guard.test.mjs` and `load-redirects.test.mjs` set `_PREVIEW` names only for preview deploys; four suites give 120 pass.

## Terraform

- `terraform fmt -check` and `terraform validate` in `infrastructure/bootstrap-policeconduct`: pass ("Success!"). No plan or apply ran.

## OpenSpec

- `npx openspec validate --all --strict`: 51 passed, 0 failed, no warnings, no info.
- Archive check: a scratch copy of the repo archived `atomic-sha-deploys`, `release-hosts` and `agency-staff-other-job-cases` in that order; `openspec validate --all --strict` on the result: 37 passed, 0 failed. The scratch copy was removed.

## Command: `npm run validate`

Run on `84eb4f3`. Exit code 0.

| Stage                          | Result                                   |
| ------------------------------ | ---------------------------------------- |
| `format:check`                 | pass                                     |
| `lint` (eslint, sqlfluff)      | pass, no findings                        |
| `validate:types` (astro check) | 362 files, 0 errors, 0 warnings, 0 hints |
| `validate:shell`               | pass                                     |
| `validate:schema`              | pass, 35 public tables                   |
| `validate:openspec`            | 51 passed, 0 failed, 0 warnings, 0 info  |
| `scan:personal-data`           | 1633 files, 0 findings                   |
| `test`                         | pass; counts below                       |

Test counts (`npm test`):

| Suite                 | Tests | Pass | Fail | Skipped |
| --------------------- | ----- | ---- | ---- | ------- |
| test:contacts         | 2     | 2    | 0    | 0       |
| test:annotations      | 17    | 17   | 0    | 0       |
| test:analytics-config | 19    | 19   | 0    | 0       |
| test:client           | 48    | 48   | 0    | 0       |
| test:redirects        | 169   | 169  | 0    | 0       |
| test:media            | 3     | 3    | 0    | 0       |
| test:lambda           | 50    | 50   | 0    | 0       |
| test:css              | 8     | 8    | 0    | 0       |
| test:personal-data    | 16    | 16   | 0    | 0       |
| test:data             | 31    | 31   | 0    | 0       |
| test:coverage         | 59    | 59   | 0    | 0       |
| test:e2e (Playwright) | 255   | 255  | 0    | 0       |
| test:infra            | 165   | 165  | 0    | 0       |
| test:audit            | 8     | 8    | 0    | 0       |

Skips: none. Every suite reports 0 skipped, and Playwright reports no skipped or flaky tests.

## Warnings and dispositions

- Playwright dev-server output carries 11 `getStaticPaths()` "no matching static path" router warnings. Each comes from a test that requests a URL that must 404 (for example `/this-page-does-not-exist/`, `/ak/licensing-authority/`). Intended; no action.
- Playwright dev-server output carries two `console.error` lines from the contact-form test that mocks a submission failure and a verification-email failure. Intended; no action.
- Lambda test output prints a Google auth library notice about `fromJSON` credential configuration. Third-party notice, not from this repo's code; no action.

## Open items

- The routing doc says forms "retain their existing behavior". The owner ruling keeps the forms-origin requirement in this change; the routing doc text is unchanged.
- The `atomic-sha-deploys` shared-redirects requirements describe redirect files served through an origin group. The routing doc describes redirect transport differently; the two need one owner decision before either is implemented further.

## Owner steps (not run by the agent)

The agent ran no Terraform apply, no AWS write, no deploy and no cutover. These steps implement the routing doc's step 5 ([Deployment folder routing](../../../docs/deployment-folder-routing.md), "Detailed Implementation Plan", step 5). Run them in order, from the release checkout of `main` after the PR merges, in Bash, with `AWS_PROFILE` set to the policeconduct account and the git-ignored Terraform inputs present. Keep every working file outside the repository.

1. Load the resource names and make a work folder.

   ```bash
   eval "$(node scripts/terraform-outputs.mjs S3_BUCKET KVS_ARN CLOUDFRONT_DIST_ID S3_BUCKET_PREVIEW KVS_ARN_PREVIEW CLOUDFRONT_DIST_PREVIEW)"
   work="$(mktemp -d)"
   ```

2. Inventory the public site-bucket folders before the release wildcard goes live. Every listed folder becomes reachable at `<folder>.release.policeconduct.org`. Move any material that must stay private out of the served prefixes before step 8.

   ```bash
   aws s3api list-objects-v2 --bucket "$S3_BUCKET" --delimiter / \
     --query 'CommonPrefixes[].Prefix' --output text | tr '\t' '\n' > "$work/site-folders"
   ```

3. Pause preview publishers and PR-close cleanup. Previews are published by hand, so stop running `npm run deploy -- preview`. Disable the PR-close workflow:

   ```bash
   gh workflow disable cleanup-preview.yml
   ```

4. Capture the old preview keys and their selected folders. Keep the files until the rollback window ends.

   ```bash
   preview_keys() { # every "key<TAB>value" in the preview store, paged
     local token="" page
     while :; do
       page="$(aws cloudfront-keyvaluestore list-keys --kvs-arn "$KVS_ARN_PREVIEW" ${token:+--next-token "$token"} --output json)" || return 1
       node -e 'const j=JSON.parse(process.argv[1]);for(const i of j.Items||[])console.log(i.Key+"\t"+i.Value)' "$page"
       token="$(node -e 'console.log(JSON.parse(process.argv[1]).NextToken||"")' "$page")"
       [[ -n "$token" ]] || break
     done
   }
   preview_keys > "$work/preview-keys"
   awk -F'\t' '$1 ~ /^current:/ {sub(/^current:/, "", $1); print $1 "\t" $2}' "$work/preview-keys" > "$work/label-folder"
   aws s3api list-objects-v2 --bucket "$S3_BUCKET_PREVIEW" --delimiter / \
     --query 'CommonPrefixes[].Prefix' --output text | tr '\t' '\n' > "$work/preview-folders"
   ```

   `label-folder` maps each `<label>` to its `<old-folder>`. Leave out `main` unless its source is independently confirmed to be a named `main` preview: the old router shared `current:main` between the bare preview and `main.preview`.

5. Check each planned destination. For every `<label>` in `label-folder`, stop if `<label>/` already exists in `preview-folders` as a different active legacy folder, or if any key in `preview-keys` already starts with `r:<label>:` or `o:<label>:` for a different folder.

6. Stage each label. For every `<label> <old-folder>` pair:

   ```bash
   aws s3 cp --recursive "s3://$S3_BUCKET_PREVIEW/<old-folder>/build/" "s3://$S3_BUCKET_PREVIEW/<label>/build/" --metadata-directive COPY
   aws s3 cp --recursive "s3://$S3_BUCKET_PREVIEW/<old-folder>/override/" "s3://$S3_BUCKET_PREVIEW/<label>/override/" --metadata-directive COPY
   aws s3 cp "s3://$S3_BUCKET_PREVIEW/<old-folder>/build/_redirect-map.json" "s3://$S3_BUCKET_PREVIEW/<label>/redirect/_redirect-map.json"
   ```

   Then build the key copies: every `r:<old-folder>:<path>` and `o:<old-folder>:<path>` key becomes `r:<label>:<path>` and `o:<label>:<path>` with the same value. Keep the old keys.

   ```bash
   node -e '
     const fs = require("node:fs");
     const pairs = fs.readFileSync(process.argv[1], "utf8").trim().split("\n").map((l) => l.split("\t"));
     const keys = fs.readFileSync(process.argv[2], "utf8").trim().split("\n").map((l) => l.split("\t"));
     const puts = [];
     for (const [label, folder] of pairs)
       for (const [key, value] of keys)
         for (const kind of ["r", "o"])
           if (key.startsWith(`${kind}:${folder}:`))
             puts.push({ Key: `${kind}:${label}:` + key.slice(kind.length + folder.length + 2), Value: value });
     const bytes = keys.reduce((n, [k, v]) => n + Buffer.byteLength(k) + Buffer.byteLength(v), 0)
       + puts.reduce((n, p) => n + Buffer.byteLength(p.Key) + Buffer.byteLength(p.Value), 0);
     console.error(`${puts.length} keys to copy; store after copy: ${bytes} bytes of 5 MiB`);
     if (bytes > 5 * 1024 * 1024) process.exit(1);
     for (let i = 0; i < puts.length; i += 50)
       fs.writeFileSync(`${process.argv[3]}/puts-${String(i / 50).padStart(5, "0")}.json`, JSON.stringify(puts.slice(i, i + 50)));
   ' "$work/label-folder" "$work/preview-keys" "$work"
   for batch in "$work"/puts-*.json; do
     etag="$(aws cloudfront-keyvaluestore describe-key-value-store --kvs-arn "$KVS_ARN_PREVIEW" --query ETag --output text)"
     aws cloudfront-keyvaluestore update-keys --kvs-arn "$KVS_ARN_PREVIEW" --if-match "$etag" --puts "file://$batch" >/dev/null
   done
   ```

   A size failure blocks the cutover until the migration sequence or storage is resolved.

7. Read-only plan. Run the wrapper and read the printed plan; answer anything but `yes` at the prompt.

   ```bash
   TERRAFORM_APPROVED_DESTROYS=$'aws_acm_certificate.site\naws_acm_certificate_validation.site\naws_route53_record.preview_root["A"]\naws_route53_record.preview_root["AAAA"]' \
     PHASE=full bash infrastructure/bootstrap-policeconduct/scripts/apply.sh
   ```

   Pass, for this change's resources: design.md Decision 6. Add `aws_route53_record.acm_validation["policeconduct.org"]` and `aws_route53_record.acm_validation["www.policeconduct.org"]` to the list only if the plan shows them as replace. The plan also carries the other changes on this branch (`atomic-sha-deploys`, `publish-release-news`); read their expected plans before approving any other destroy.

8. Apply. Run step 7 again and answer `yes`. If the apply stops on certificate validation, check the `*.release.policeconduct.org` validation record in Route 53, fix it, and rerun with the same list.

9. Invalidate both distributions and wait for them.

   ```bash
   for dist in "$CLOUDFRONT_DIST_ID" "$CLOUDFRONT_DIST_PREVIEW"; do
     id="$(aws cloudfront create-invalidation --distribution-id "$dist" --paths '/*' --query Invalidation.Id --output text)"
     aws cloudfront wait distribution-deployed --id "$dist"
     aws cloudfront wait invalidation-completed --distribution-id "$dist" --id "$id"
   done
   ```

10. Check.

    ```bash
    curl -sI https://policeconduct.org/ | head -3                       # 301 to www (unless www_record_mode is none)
    curl -sI https://www.policeconduct.org/ | head -1                   # 200
    curl -sI https://gfn.preview.policeconduct.org/ | head -1           # 200 when the gfn folder exists
    dig +short preview.policeconduct.org release.policeconduct.org      # no answer
    curl -sI https://<label>.preview.policeconduct.org/<old-path>/      # 301 from a migrated redirect
    curl -s https://<label>.preview.policeconduct.org/<override-path>/ | head  # the migrated override
    curl -sI https://<release-id>.release.policeconduct.org/ | head -1  # 200
    curl -s https://<release-id>.release.policeconduct.org/robots.txt   # User-agent: * / Disallow: /
    curl -sI https://0000000.release.policeconduct.org/ | head -1       # 404
    for origin in https://<release-id>.release.policeconduct.org https://www.policeconduct.org https://pr-<N>.preview.policeconduct.org; do
      curl -s -o /dev/null -w "$origin %{http_code}\n" -X OPTIONS -H "Origin: $origin" https://www.policeconduct.org/api/forms/submit
    done   # 204, 204, 403
    for origin in https://pr-<N>.preview.policeconduct.org https://www.policeconduct.org; do
      curl -s -o /dev/null -w "$origin %{http_code}\n" -X OPTIONS -H "Origin: $origin" https://pr-<N>.preview.policeconduct.org/api/forms/submit
    done   # 204, 403
    ```

    In a browser on the release host of the first production release built after merge, the network panel shows no `www.googletagmanager.com` and no Sentry request. Older releases still start Sentry (design.md, Risks).

11. Resume preview publishing and cleanup.

    ```bash
    gh workflow enable cleanup-preview.yml
    ```

12. On failure: keep writers paused; restore the prior preview function, deploy scripts and PR-close cleanup together; check the restored routes; run a disposable preview deploy and cleanup before resuming. If the release aliases must be rolled back, remove the release wildcard aliases and restore the previous site certificate with Terraform.

13. Retain the old preview objects and keys while rollback remains an option. After the window ends, remove obsolete keys only after checking that no live folder uses their namespace.

14. Record the evidence from steps 2-11 in this file.
