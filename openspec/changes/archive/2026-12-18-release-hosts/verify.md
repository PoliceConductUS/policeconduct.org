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
   eval "$(node scripts/terraform-outputs.mjs S3_BUCKET KVS_ARN CLOUDFRONT_DIST_ID S3_BUCKET_PREVIEW CLOUDFRONT_DIST_PREVIEW)"
   ```

3. Inventory the public site-bucket folders. Every listed folder becomes reachable at `<folder>.release.policeconduct.org`. Move material that must stay private out of the served prefixes before step 8.

   ```bash
   aws s3api list-objects-v2 --bucket "$S3_BUCKET" --delimiter / \
     --query 'CommonPrefixes[].Prefix' --output text | tr '\t' '\n' > "$work/site-folders"
   cat "$work/site-folders"
   ```

4. Check the named previews. The preview distribution was switched before the merge (`atomic-sha-deploys` task 7.1), its key value store is gone, and each named preview was copied to the one-folder layout then.

   ```bash
   aws s3api list-objects-v2 --bucket "$S3_BUCKET_PREVIEW" --delimiter / \
     --query 'CommonPrefixes[].Prefix' --output text | tr '\t' '\n' | tee "$work/preview-folders"
   ```

5. Run the first steps of `atomic-sha-deploys/plan.md`, "Cutover": the forms functions and the certificate.
6. Put the live release in the one-folder layout (the same plan, step 2), so `www` keeps its pages and redirects when the router changes.

7. Read-only plan. Run the wrapper and read the printed plan; answer anything but `yes` at the prompt.

   ```bash
   TERRAFORM_APPROVED_DESTROYS=$'aws_cloudfront_function.preview_noindex\naws_acm_certificate.site\naws_acm_certificate_validation.site\naws_route53_record.preview_root["A"]\naws_route53_record.preview_root["AAAA"]' \
     PHASE=full bash infrastructure/bootstrap-policeconduct/scripts/apply.sh
   ```

   Pass, for this change's resources: design.md Decision 6. When the plan shows `aws_route53_record.acm_validation["policeconduct.org"]` and `aws_route53_record.acm_validation["www.policeconduct.org"]` as replace, run the same command with those two addresses appended to the list:

   ```bash
   TERRAFORM_APPROVED_DESTROYS=$'aws_cloudfront_function.preview_noindex\naws_acm_certificate.site\naws_acm_certificate_validation.site\naws_route53_record.preview_root["A"]\naws_route53_record.preview_root["AAAA"]\naws_route53_record.acm_validation["policeconduct.org"]\naws_route53_record.acm_validation["www.policeconduct.org"]' \
     PHASE=full bash infrastructure/bootstrap-policeconduct/scripts/apply.sh
   ```

   `aws_cloudfront_function.preview_noindex` belongs to `atomic-sha-deploys`; leave it out when the preview apply in its task 7.1 already removed it. Read the expected plans of `atomic-sha-deploys` and `publish-release-news` before approving any other destroy.

8. Apply: run the step 7 command that matched the plan and answer `yes`. If the apply stops on certificate validation, read the `*.release.policeconduct.org` validation record, then rerun the same command:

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
    redirect_path="$(curl -s https://www.policeconduct.org/_redirect-map.json | node -e 'let s="";process.stdin.on("data",(c)=>(s+=c)).on("end",()=>console.log(JSON.parse(s).redirects[0].from))')"
    code() { curl -s -o /dev/null -w "%{http_code} $1\n" "$1"; }
    curl -sI https://policeconduct.org/ | head -1                          # 301 (200 when www_record_mode is none)
    code https://www.policeconduct.org/                                     # 200
    code https://gfn.preview.policeconduct.org/                             # 200 when the gfn folder exists
    dig +short preview.policeconduct.org release.policeconduct.org          # no output
    code "https://$release_id.release.policeconduct.org/"                   # 200
    curl -s "https://$release_id.release.policeconduct.org/robots.txt"      # User-agent: * / Disallow: /
    curl -s https://gfn.preview.policeconduct.org/robots.txt                # User-agent: * / Disallow: /
    code "https://$release_id.release.policeconduct.org/data/"              # 404
    code "https://$release_id.release.policeconduct.org/$release_id/_redirect-map.json"  # 404
    code https://gfn.preview.policeconduct.org/data/                        # 404
    code https://0000000.release.policeconduct.org/                         # 404
    code "https://www.policeconduct.org$redirect_path"                      # 301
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

12. On failure: restore only this change's production resources from a worktree of the pre-merge commit: the router function, the site distribution (its aliases and certificate), the site certificate and its validation records, and the release wildcard records. The preview distribution stays as it is; the previous preview router needs a store that no longer exists. The `-target` list keeps every other resource out of the plan. A targeted resource is restored whole from the pre-merge config, so an edit another change made to the router or the distribution is reverted with it; read the plan before answering `yes`.

    ```bash
    rollback="$(dirname "$PWD")/release-hosts-rollback"
    git worktree add --detach "$rollback" "$(cat "$work/pre-merge-sha")"
    cp .env "$rollback/.env"
    cp infrastructure/bootstrap-policeconduct/terraform.tfvars "$rollback/infrastructure/bootstrap-policeconduct/terraform.tfvars"
    terraform -chdir="$rollback/infrastructure/bootstrap-policeconduct" init
    TERRAFORM_APPROVED_DESTROYS=$'aws_acm_certificate.site\naws_acm_certificate_validation.site\naws_route53_record.release_wildcard["A"]\naws_route53_record.release_wildcard["AAAA"]\naws_route53_record.acm_validation["*.release.policeconduct.org"]' \
      PHASE=full bash "$rollback/infrastructure/bootstrap-policeconduct/scripts/apply.sh" \
      -target=aws_cloudfront_function.index_rewrite \
      -target=aws_cloudfront_distribution.site \
      -target=aws_acm_certificate.site \
      -target=aws_acm_certificate_validation.site \
      -target=aws_route53_record.acm_validation \
      -target=aws_route53_record.release_wildcard
    ```

    Pass: the plan deletes or replaces only the five approved addresses and updates the router function and the site distribution. When the plan also replaces `aws_route53_record.acm_validation["policeconduct.org"]` and `aws_route53_record.acm_validation["www.policeconduct.org"]` (as in step 7), run the same command with those two addresses appended to the list. Any other delete is refused by the guard; nothing changes, and the plan output names the resource. Then invalidate and check:

    ```bash
    id="$(aws cloudfront create-invalidation --distribution-id "$CLOUDFRONT_DIST_ID" --paths '/*' --query Invalidation.Id --output text)"
    aws cloudfront wait distribution-deployed --id "$CLOUDFRONT_DIST_ID"
    aws cloudfront wait invalidation-completed --distribution-id "$CLOUDFRONT_DIST_ID" --id "$id"
    curl -s -o /dev/null -w "%{http_code} www\n" https://www.policeconduct.org/               # 200
    ```

13. Keep `<live>/build/` and the production `r:` keys while rollback remains an option (`atomic-sha-deploys/plan.md`, "Cutover", step 6).
14. Record the evidence from steps 3-11 in this file.

## Cutover evidence (2026-12-17)

Run from `main` at `f7c64b9`, following the owner steps above.

| Step                                | Result                                                                                                                                                                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Pause cleanup                    | `cleanup-preview.yml` disabled before the cutover and enabled again after it.                                                                                                                                                          |
| 3-5. Read-only plan, targeted apply | The plan matched design.md Decision 6. Targeted apply: 5 added, 3 changed, 3 destroyed (the approved certificate replacements). The production forms Lambda has `FORMS_API_VERSION=f7c64b9` and `FORMS_ORIGIN_ENVIRONMENT=production`. |
| 6-8. One-folder copy and redirects  | Live release `2c594baf` copied to the one-folder layout: 188,094 files, 0 missing. 25,649 redirect files written; 17 wildcard rules dropped.                                                                                           |
| 9. Full apply                       | 2 added, 8 changed, 2 destroyed (`preview_noindex` and the deposed old certificate). Both distributions invalidated.                                                                                                                   |
| 10. Release                         | `npm run deploy -- prod` published `f7c64b9`: 176,507 pages, 25,647 redirects. KVS `current` = `f7c64b9408afa833bea3b243d34930fd8fbb3e64`.                                                                                             |
| 11. Redirect check                  | `npm run redirects:check -- https://www.policeconduct.org`: 25,647 redirects checked, 0 failed.                                                                                                                                        |

Live checks, repeated 2026-12-18:

| Check                                                                         | Expected             | Result                                                                                                                     |
| ----------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `https://policeconduct.org/`                                                  | 301 to `www`         | 301 to `https://www.policeconduct.org/`                                                                                    |
| `https://www.policeconduct.org/`                                              | 200, current release | 200, `data-release-id="f7c64b9408afa833bea3b243d34930fd8fbb3e64"`                                                          |
| `https://gfn.preview.policeconduct.org/`                                      | 200                  | 200                                                                                                                        |
| `https://f7c64b9408afa833bea3b243d34930fd8fbb3e64.release.policeconduct.org/` | 200                  | 200                                                                                                                        |
| `https://0000000.release.policeconduct.org/` (missing label)                  | 404                  | 404                                                                                                                        |
| DNS `preview.policeconduct.org`, `release.policeconduct.org`                  | no A or AAAA         | none                                                                                                                       |
| Missing page on `www`                                                         | 404                  | 404                                                                                                                        |
| Forms `OPTIONS`, `Origin: https://www.policeconduct.org`                      | 204                  | 204                                                                                                                        |
| Forms `OPTIONS`, `Origin: https://gfn.preview.policeconduct.org`              | 403                  | **404** at cutover: the distribution mapped a 403 to `/404.html`. PR #61 removed the mapping; 403 after its apply (below). |

No Google tag and no Sentry request on a release host, checked 2026-12-18 with headless Chromium (8 s after `load`, then a scroll): `https://f7c64b9408afa833bea3b243d34930fd8fbb3e64.release.policeconduct.org/` made no request to `googletagmanager.com`, `google-analytics.com` or `*.sentry.io`, and `window.gtag` and `window.__IPC_SENTRY_FEEDBACK__` are undefined. The same check on `https://www.policeconduct.org/` requested `gtag/js`, a Google Analytics `collect` and a Sentry `envelope`.

## Forms 403 after PR #61, 2026-12-18

`main` at `e79d54c`; `PHASE=full bash infrastructure/bootstrap-policeconduct/scripts/apply.sh`: plan 0 to add, 8 to change, 0 to destroy; applied, and a second plan reports no changes.

| Check                                                                                    | Expected              | Observed                                  |
| ---------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------- |
| `OPTIONS www…/api/forms/submit`, `Origin: https://www.policeconduct.org`                 | 204                   | 204                                       |
| `OPTIONS www…/api/forms/submit`, `Origin: https://gfn.preview.policeconduct.org`         | 403                   | 403                                       |
| `OPTIONS www…/api/forms/submit`, `Origin: https://f7c64b9….release.policeconduct.org`    | 204                   | 204                                       |
| `OPTIONS www…/api/forms/submit`, `Origin: https://evil.example`                          | 403                   | 403                                       |
| `OPTIONS gfn.preview…/api/forms/submit`, `Origin: https://gfn.preview.policeconduct.org` | 204                   | 204                                       |
| `OPTIONS gfn.preview…/api/forms/submit`, `Origin: https://www.policeconduct.org`         | 403                   | 403                                       |
| Missing page on `www`, `gfn.preview` and the release host                                | 404 with the 404 page | 404, "Page Not Found" / "Page not found." |

Task 9.3 is complete: every check above and in "Cutover evidence" passes.
