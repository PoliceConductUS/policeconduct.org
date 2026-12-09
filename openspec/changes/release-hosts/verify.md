# Verification: release-hosts

## Head

- Validated head: `00c7382` on branch `ddl-openspec`. Worktree clean when `npm run validate` ran. The only later commit records this file and the publish-from-selected-agencies `verify.md`.
- Runtime: Node 26.13.1 (`mise.toml`). `npm ci` ran in this worktree before validation; `npm ls` reports no missing, invalid or extraneous packages.
- Environment: `DATABASE_URL` pointing at the shared local database (127.0.0.1:54322). No reset, no data load.

## Commits

| Commit    | Scope                                                                                       |
| --------- | ------------------------------------------------------------------------------------------- |
| `213f399` | Router: exact release and preview folders; deploy scripts write only the chosen environment |
| `b857104` | Terraform: release wildcard SAN, alias and DNS; bare preview records and alias removed      |
| `3a1a799` | Forms API: `FORMS_ORIGIN_ENVIRONMENT` per function; production accepts `<folder>.release`   |
| `f8a33c3` | Sentry off on release hosts (`isReleaseHost`); analytics and Sentry e2e on release origins  |
| `a19c623` | Deploy tests: production deploys run without `_PREVIEW` outputs                             |
| `e598b90` | EGM docs and README: bare hosts 404, production-only deploys, forms origins, release hosts  |
| `d559912` | Change artifacts reconciled with the routing doc (`docs/deployment-folder-routing.md`)      |
| `84eb4f3` | Long OpenSpec requirements split; `validate:openspec` has no warnings and no info           |
| `714b9cc` | Router test covers the `/<folder>/redirect/` request filter; preview entrypoint comment     |
| `43f94cf` | Owner steps are runnable commands; cleanup paused before merge; closed and `main` labels    |

## Test first

- Forms API (tasks 5.1-5.6): the three new tests in `index.test.mjs` (origins allowed per environment, origins refused per environment, missing or unknown `FORMS_ORIGIN_ENVIRONMENT` rejects OPTIONS, POST and GET) failed against the old `pr-N`-only rule, then passed. `test:lambda` reports 50 pass; c8 covers every new line in `index.mjs`.
- Deploy check (task 5.6): the four new `deploy-forms-api.test.mjs` scenarios (origin setting missing or wrong, for preview and for production) failed before the `jq` check existed, then passed.
- Release-host test (task 6.1): `scripts/release-host.test.mjs` failed on the missing module, then passed after `src/lib/client/release-host.js` was added.
- Sentry (tasks 6.4-6.6): `forms-submit.spec.mjs` "feedback › release host has no Sentry" failed against the old `sentry.client.config.ts`, then passed. "feedback › www keeps Sentry" passed before and after.
- Router filter: the `/<folder>/redirect/` path in `cloudfront-router.test.mjs` fails 3 cases (one per host) when `redirect` is removed from the router's filter, and passes with it.
- Guard test (task 3.1): `deploy-release-guard.test.mjs` and `load-redirects.test.mjs` set `_PREVIEW` names only for preview deploys; four suites give 120 pass.

## Terraform

- `terraform fmt -check` and `terraform validate` in `infrastructure/bootstrap-policeconduct`: pass ("Success!"). No plan or apply ran.

## OpenSpec

- `npx openspec validate --all --strict`: 51 passed, 0 failed, no warnings, no info.
- Archive check: a scratch copy of the repo archived `atomic-sha-deploys`, `release-hosts` and `agency-staff-other-job-cases` in that order; `openspec validate --all --strict` on the result: 37 passed, 0 failed. The scratch copy was removed.

## Command: `npm run validate`

Run on `00c7382`. Exit code 0.

| Stage                          | Result                                   |
| ------------------------------ | ---------------------------------------- |
| `format:check`                 | pass                                     |
| `lint` (eslint, sqlfluff)      | pass, no findings                        |
| `validate:types` (astro check) | 361 files, 0 errors, 0 warnings, 0 hints |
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
| test:e2e (Playwright) | 270   | 270  | 0    | 0       |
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

The agent ran no Terraform apply, no AWS write, no deploy and no cutover. These steps implement the routing doc's step 5 ([Deployment folder routing](../../../docs/deployment-folder-routing.md), "Detailed Implementation Plan", step 5). Run every block in one Bash session, in order, from the repository root of the release checkout of `main`, with `AWS_PROFILE` set to the policeconduct account and the git-ignored Terraform inputs (`.env`, `infrastructure/bootstrap-policeconduct/terraform.tfvars`, an initialized `.terraform/`) present. Working files stay in `$work`, outside the repository.

1. Before the pull request merges: pause PR-close cleanup and record the pre-merge `main`. Merging closes the pull request, and `cleanup-preview.yml` runs on that event, so it is disabled first.

   ```bash
   work="$HOME/release-hosts-cutover"
   mkdir -p "$work"
   gh workflow disable cleanup-preview.yml
   git fetch origin
   git rev-parse origin/main > "$work/pre-merge-sha"
   ```

   Stop running `npm run deploy -- preview` until step 11. Then merge the pull request.

2. After the merge: update the checkout and load the resource names.

   ```bash
   git pull --ff-only
   eval "$(node scripts/terraform-outputs.mjs S3_BUCKET KVS_ARN CLOUDFRONT_DIST_ID S3_BUCKET_PREVIEW KVS_ARN_PREVIEW CLOUDFRONT_DIST_PREVIEW)"
   ```

3. Inventory the public site-bucket folders. Every listed folder becomes reachable at `<folder>.release.policeconduct.org`. Move material that must stay private out of the served prefixes before step 8.

   ```bash
   aws s3api list-objects-v2 --bucket "$S3_BUCKET" --delimiter / \
     --query 'CommonPrefixes[].Prefix' --output text | tr '\t' '\n' > "$work/site-folders"
   cat "$work/site-folders"
   ```

4. Capture the old preview keys and folders, and write the labels to stage. `current:main` is left out, because the old router shared it between the bare preview and `main.preview`. A `pr-<N>` label is left out unless pull request N is open. Keep the files until the rollback window ends.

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
   aws s3api list-objects-v2 --bucket "$S3_BUCKET_PREVIEW" --delimiter / \
     --query 'CommonPrefixes[].Prefix' --output text | tr '\t' '\n' > "$work/preview-folders"
   awk -F'\t' '$1 ~ /^current:/ && $1 != "current:main" {sub(/^current:/, "", $1); print $1 "\t" $2}' \
     "$work/preview-keys" > "$work/label-folder-all"
   : > "$work/label-folder"
   while IFS=$'\t' read -r label folder; do
     if [[ "$label" =~ ^pr-([0-9]+)$ ]]; then
       [[ "$(gh pr view "${BASH_REMATCH[1]}" --json state --jq .state < /dev/null)" == OPEN ]] || continue
     fi
     printf '%s\t%s\n' "$label" "$folder" >> "$work/label-folder"
   done < "$work/label-folder-all"
   cat "$work/label-folder"
   ```

   To stage `main` after its source is independently confirmed to be a named `main` preview, run:

   ```bash
   awk -F'\t' '$1 == "current:main" {print "main\t" $2}' "$work/preview-keys" >> "$work/label-folder"
   ```

5. Check each planned destination. The block prints `STOP` for a label whose folder or key namespace already belongs to a different legacy folder; any `STOP` blocks the cutover.

   ```bash
   collisions=0
   while IFS=$'\t' read -r label folder; do
     [[ "$label" == "$folder" ]] && continue
     if grep -Fxq "$label/" "$work/preview-folders"; then
       echo "STOP: $label/ is an existing legacy folder"; collisions=$((collisions + 1))
     fi
     if cut -f1 "$work/preview-keys" | grep -Eq "^[ro]:$label:"; then
       echo "STOP: r:$label: or o:$label: keys already exist"; collisions=$((collisions + 1))
     fi
   done < "$work/label-folder"
   echo "collisions: $collisions"
   ```

6. Stage each label: copy its folder, save its redirect manifest, then copy its redirect and override keys. Old objects and keys stay.

   ```bash
   while IFS=$'\t' read -r label folder; do
     [[ "$label" == "$folder" ]] && continue
     aws s3 cp --recursive "s3://$S3_BUCKET_PREVIEW/$folder/build/" "s3://$S3_BUCKET_PREVIEW/$label/build/" --metadata-directive COPY < /dev/null
     aws s3 cp --recursive "s3://$S3_BUCKET_PREVIEW/$folder/override/" "s3://$S3_BUCKET_PREVIEW/$label/override/" --metadata-directive COPY < /dev/null
     aws s3 cp "s3://$S3_BUCKET_PREVIEW/$folder/build/_redirect-map.json" "s3://$S3_BUCKET_PREVIEW/$label/redirect/_redirect-map.json" < /dev/null
   done < "$work/label-folder"
   node -e '
     const fs = require("node:fs");
     const pairs = fs.readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")).filter(([label, folder]) => label !== folder);
     const keys = fs.readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean).map((l) => l.split("\t"));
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
   ' "$work/label-folder" "$work/preview-keys" "$work" &&
   for batch in "$work"/puts-*.json; do
     [[ -e "$batch" ]] || continue
     etag="$(aws cloudfront-keyvaluestore describe-key-value-store --kvs-arn "$KVS_ARN_PREVIEW" --query ETag --output text)"
     aws cloudfront-keyvaluestore update-keys --kvs-arn "$KVS_ARN_PREVIEW" --if-match "$etag" --puts "file://$batch" >/dev/null
   done
   ```

   A size failure (`node` exits 1 and no key is written) blocks the cutover until the migration sequence or storage is resolved.

7. Read-only plan. Run the wrapper and read the printed plan; answer anything but `yes` at the prompt.

   ```bash
   TERRAFORM_APPROVED_DESTROYS=$'aws_acm_certificate.site\naws_acm_certificate_validation.site\naws_route53_record.preview_root["A"]\naws_route53_record.preview_root["AAAA"]' \
     PHASE=full bash infrastructure/bootstrap-policeconduct/scripts/apply.sh
   ```

   Pass, for this change's resources: design.md Decision 6. When the plan shows `aws_route53_record.acm_validation["policeconduct.org"]` and `aws_route53_record.acm_validation["www.policeconduct.org"]` as replace, run the same command with those two addresses appended to the list:

   ```bash
   TERRAFORM_APPROVED_DESTROYS=$'aws_acm_certificate.site\naws_acm_certificate_validation.site\naws_route53_record.preview_root["A"]\naws_route53_record.preview_root["AAAA"]\naws_route53_record.acm_validation["policeconduct.org"]\naws_route53_record.acm_validation["www.policeconduct.org"]' \
     PHASE=full bash infrastructure/bootstrap-policeconduct/scripts/apply.sh
   ```

   The plan also carries the other changes on this branch (`atomic-sha-deploys`, `publish-release-news`); read their expected plans before approving any other destroy.

8. Apply. Run the step 7 command that matched the plan and answer `yes`. If the apply stops on certificate validation, read the `*.release.policeconduct.org` validation record, then rerun the same command:

   ```bash
   aws route53 list-resource-record-sets --hosted-zone-id "$(terraform -chdir=infrastructure/bootstrap-policeconduct output -raw route53_zone_id)" \
     --query "ResourceRecordSets[?contains(Name, 'release.policeconduct.org')]"
   ```

9. Invalidate both distributions and wait for them.

   ```bash
   for dist in "$CLOUDFRONT_DIST_ID" "$CLOUDFRONT_DIST_PREVIEW"; do
     id="$(aws cloudfront create-invalidation --distribution-id "$dist" --paths '/*' --query Invalidation.Id --output text)"
     aws cloudfront wait distribution-deployed --id "$dist"
     aws cloudfront wait invalidation-completed --distribution-id "$dist" --id "$id"
   done
   ```

10. Live checks. Each line prints the observed value; the expected value is in the comment.

    ```bash
    release_id="$(aws cloudfront-keyvaluestore get-key --kvs-arn "$KVS_ARN" --key current --query Value --output text)"
    IFS=$'\t' read -r label folder < "$work/label-folder"
    redirect_path="$(awk -F'\t' -v p="r:$folder:" 'index($1, p) == 1 && $1 !~ /\*$/ {print substr($1, length(p) + 1); exit}' "$work/preview-keys")"
    override_path="$(awk -F'\t' -v p="o:$folder:" 'index($1, p) == 1 {sub(/index\.html$/, "", $1); print substr($1, length(p) + 1); exit}' "$work/preview-keys")"
    code() { curl -s -o /dev/null -w "%{http_code} $1\n" "$1"; }
    curl -sI https://policeconduct.org/ | head -1                          # 301 (200 when www_record_mode is none)
    code https://www.policeconduct.org/                                     # 200
    code https://gfn.preview.policeconduct.org/                             # 200 when the gfn folder exists
    dig +short preview.policeconduct.org release.policeconduct.org          # no output
    code "https://$release_id.release.policeconduct.org/"                   # 200
    curl -s "https://$release_id.release.policeconduct.org/robots.txt"      # User-agent: * / Disallow: /
    curl -s https://gfn.preview.policeconduct.org/robots.txt                # User-agent: * / Disallow: /
    code "https://$release_id.release.policeconduct.org/data/"              # 404
    code "https://$release_id.release.policeconduct.org/$release_id/redirect/_redirect-map.json"  # 404
    code https://gfn.preview.policeconduct.org/data/                        # 404
    code https://0000000.release.policeconduct.org/                         # 404
    if [[ -n "$label" && -n "$redirect_path" ]]; then code "https://$label.preview.policeconduct.org$redirect_path"; else echo "no migrated redirect"; fi   # 301
    if [[ -n "$label" && -n "$override_path" ]]; then code "https://$label.preview.policeconduct.org$override_path"; else echo "no migrated override"; fi  # 200
    for origin in "https://$release_id.release.policeconduct.org" https://www.policeconduct.org https://gfn.preview.policeconduct.org; do
      curl -s -o /dev/null -w "$origin %{http_code}\n" -X OPTIONS -H "Origin: $origin" https://www.policeconduct.org/api/forms/submit
    done   # 204, 204, 403
    for origin in https://gfn.preview.policeconduct.org https://www.policeconduct.org; do
      curl -s -o /dev/null -w "$origin %{http_code}\n" -X OPTIONS -H "Origin: $origin" https://gfn.preview.policeconduct.org/api/forms/submit
    done   # 204, 403
    ```

    In a browser on the release host of the first production release built after merge, the network panel shows no `www.googletagmanager.com` and no Sentry request. Older releases still start Sentry (design.md, Risks).

11. Resume preview publishing and cleanup.

    ```bash
    gh workflow enable cleanup-preview.yml
    ```

12. On failure: keep `cleanup-preview.yml` disabled and previews paused. Restore only this change's resources from a worktree of the pre-merge commit: the router functions, both distributions (their aliases and certificate), the site certificate and its validation records, the release wildcard records and the bare preview records. The `-target` list keeps every other resource out of the plan, so the other stacked changes stay applied. A targeted resource is restored whole from the pre-merge config, so an edit another change made to the router or a distribution is reverted with it; read the plan before answering `yes`.

    ```bash
    rollback="$(dirname "$PWD")/release-hosts-rollback"
    git worktree add --detach "$rollback" "$(cat "$work/pre-merge-sha")"
    cp .env "$rollback/.env"
    cp infrastructure/bootstrap-policeconduct/terraform.tfvars "$rollback/infrastructure/bootstrap-policeconduct/terraform.tfvars"
    terraform -chdir="$rollback/infrastructure/bootstrap-policeconduct" init
    TERRAFORM_APPROVED_DESTROYS=$'aws_acm_certificate.site\naws_acm_certificate_validation.site\naws_route53_record.release_wildcard["A"]\naws_route53_record.release_wildcard["AAAA"]\naws_route53_record.acm_validation["*.release.policeconduct.org"]' \
      PHASE=full bash "$rollback/infrastructure/bootstrap-policeconduct/scripts/apply.sh" \
      -target=aws_cloudfront_function.index_rewrite \
      -target=aws_cloudfront_function.preview_router \
      -target=aws_cloudfront_distribution.site \
      -target=aws_cloudfront_distribution.preview \
      -target=aws_acm_certificate.site \
      -target=aws_acm_certificate_validation.site \
      -target=aws_route53_record.acm_validation \
      -target=aws_route53_record.release_wildcard \
      -target=aws_route53_record.preview_root
    ```

    Pass: the plan deletes or replaces only the five approved addresses, creates `aws_route53_record.preview_root["A"]` and `["AAAA"]`, and updates the targeted functions and distributions. When the plan also replaces `aws_route53_record.acm_validation["policeconduct.org"]` and `aws_route53_record.acm_validation["www.policeconduct.org"]` (as in step 7), run the same command with those two addresses appended to the list. Any other delete is refused by the guard; nothing changes, and the plan output names the resource. Then invalidate and check:

    ```bash
    for dist in "$CLOUDFRONT_DIST_ID" "$CLOUDFRONT_DIST_PREVIEW"; do
      id="$(aws cloudfront create-invalidation --distribution-id "$dist" --paths '/*' --query Invalidation.Id --output text)"
      aws cloudfront wait distribution-deployed --id "$dist"
      aws cloudfront wait invalidation-completed --distribution-id "$dist" --id "$id"
    done
    curl -s -o /dev/null -w "%{http_code} bare preview\n" https://preview.policeconduct.org/   # 200
    curl -s -o /dev/null -w "%{http_code} www\n" https://www.policeconduct.org/               # 200
    ```

    Then, in the same Bash session (it holds `AWS_PROFILE` and the step 2 names such as `$KVS_ARN_PREVIEW`), run a disposable preview deploy and its cleanup with the restored scripts, before any preview is published again:

    ```bash
    (cd "$rollback" && npm ci && PR_NUMBER=999999 npm run deploy:preview)
    curl -s -o /dev/null -w "%{http_code} disposable preview\n" https://pr-999999.preview.policeconduct.org/   # 200
    (cd "$rollback" && PR_NUMBER=999999 KVS_ARN_PREVIEW="$KVS_ARN_PREVIEW" node scripts/cleanup-preview.mjs)
    ```

    `cleanup-preview.yml` stays disabled until a revert of this change merges to `main`, because the workflow runs the cleanup script on `main`.

13. Retain the old preview objects and keys while rollback remains an option. After the window ends, list the legacy folders that no staged label uses; remove their keys only after this list is checked.

    ```bash
    cut -f2 "$work/label-folder" | sort -u > "$work/staged-folders"
    cut -f1 "$work/label-folder" | sort -u > "$work/staged-labels"
    sed 's:/$::' "$work/preview-folders" | sort -u | comm -23 - "$work/staged-labels" | comm -12 - "$work/staged-folders"
    ```

14. Record the evidence from steps 3-11 in this file.
