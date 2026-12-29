# Deployment folder routing

## Problem

The preview router originally required a stored selection for each hostname. Uploading a `gfn/` folder could still yield a 404 because the router stopped before S3 when the selection was absent. A later release-host proposal also called for resolving labels through a store.

## Scope

Make preview and release URLs predictable from the S3 layout. Keep production promotion and rollback. Forms authorization is a separate concern. Redirects are designed in `openspec/changes/archive/2026-12-18-atomic-sha-deploys/design.md` ("Redirect build").

## Host contract

| Host                                 | S3 bucket | Folder selector                                                                                           |
| ------------------------------------ | --------- | --------------------------------------------------------------------------------------------------------- |
| `www.policeconduct.org`              | Site      | The production store's `current` key                                                                      |
| `policeconduct.org`                  | Site      | Redirects to `www` unless Terraform sets `www_record_mode` to `none`, which makes the apex read `current` |
| `<folder>.release.policeconduct.org` | Site      | The leftmost hostname label (`<folder>`)                                                                  |
| `<folder>.preview.policeconduct.org` | Preview   | The leftmost hostname label (`<folder>`)                                                                  |

Folder labels contain 1–63 lowercase letters, digits and internal hyphens. The router lowercases the hostname. A shortened commit SHA selects the folder with that exact label. For example, `gfn.preview.policeconduct.org/` requests `gfn/index.html`. A path with no file gets the 404 page. A missing folder reaches its distribution's shared 404 handling. A folder label does not bypass the request filters for paths such as `/data/` or a path with a `..` segment. Named release and preview hosts return a deny-all `robots.txt`.

Terraform publishes wildcard DNS and CloudFront aliases for the named preview and release hosts only. The existing preview certificate stays in place. A `pr-<number>` label shares that pull request's cleanup lifecycle even when supplied through `PREVIEW_NAME`. The table covers static requests. `/api/*` uses the existing API behaviors and allowed origins. Forms API requests must satisfy the existing origin allowlist.

One folder holds everything a host serves, in both buckets. Its name plus the requested path is the file's key: `pr-58/about/index.html`. The file is one of these:

- a page or asset the build uploaded;
- a page the daily news job wrote over the built one; S3 keeps the built page as an earlier version of the file;
- an empty redirect file at an old path that has no page, with the new path in its `redirect-location` metadata. `_redirect-map.json` lists them.

Adding a PR or release only uploads files. Removing one deletes its folder. The two distributions use separate S3 buckets. Only production has a key value store, and it holds only the `current` key, which production promotion updates.

## Alternatives considered

- Separate `build/`, `override/` and `redirect/` folders under each host folder need an ordered lookup for each request. CloudFront can do that only with a Lambda on nearly every page view, with a store of markers, or with a merged second copy of the build. One folder needs one read.
- A lookup key for every preview could switch between fully uploaded builds, giving preview an atomic cutover and easy rollback. It would require every named preview to have a correctly populated selector. That requirement caused the original failure and conflicts with direct folder URLs.
- A short-SHA index could provide shorter links and hide releases absent from the index. It would need collision handling, backfills and a withdrawal process. Exact folder names avoid that dependency. Production keeps its one selection key for the stable public hostname.

## Risks and mitigations

- A wildcard release host can expose any valid folder with public build objects, including older builds and builds still uploading. Inventory existing folders before enabling the wildcard. Publish only artifacts suitable for public access to served prefixes. Keep private or unpublished artifacts outside those prefixes. This design adds no per-release withdrawal control.
- A named preview is updated in place. Run one upload or cleanup at a time for a folder. A failed upload can leave mixed content until the same completed build is uploaded again. Production retains versioned folders and a single promotion step.
- Redirect files have no store limit. A release uploaded before redirect files existed has none, so its old URLs return 404 when it is promoted.

## Detailed Implementation Plan

1. The [CloudFront request function](../infrastructure/bootstrap-policeconduct/functions/router.js) selects the folder according to the table. Existing path normalization, the apex redirect, and preview indexing protection apply. [Terraform](../infrastructure/bootstrap-policeconduct/main.tf) adds the release wildcard to the site distribution, its ACM certificate, and Route 53. The preview distribution keeps its wildcard and existing certificate. Remove the bare preview's Route 53 records and distribution alias.
2. [Upload](../scripts/upload-release.sh) keeps the production site's commit folder and publishes preview content into the label's folder. It makes the folder equal to the build, then writes the redirect files. Private form and build records stay addressed by commit so shared preview records remain usable. Each deploy uploads to the buckets for its target environment.
3. [Publication](../scripts/promote.sh) updates the production bucket's shared `404.html` from the deployed folder and requests a `/*` invalidation. It writes the ETag-guarded `current` key for production only. A preview upload updates a live folder in place, so readers can see a partial update during a failed or ongoing upload. Retry the same completed build to finish an interrupted update. Production retains separate commit folders for promotion and rollback.
4. [PR close cleanup](../scripts/cleanup-preview.mjs) removes current objects under the exact public `pr-<number>/` prefix in the versioned preview bucket and invalidates the preview distribution. Shared private commit records and other preview folders are preserved. Retry the cleanup after a partial failure.
5. The cutover steps are in `openspec/changes/archive/2026-12-18-atomic-sha-deploys/plan.md` ("Cutover").
6. The [routing tests](../scripts/cloudfront-router.test.mjs) cover exact folder selection and that only production reads the store. The [deploy and cleanup tests](../scripts/deploy-release-guard.test.mjs) assert upload destinations, that only production writes a selection key, and exact PR scope.

## Files and verification

- Terraform and its shared viewer-request function define the host mapping. The router tests assert direct preview and release routing, the DNS label limit, and the production `current` selection.
- [The deploy entry point](../scripts/deploy.sh), [upload](../scripts/upload-release.sh) and [publication](../scripts/promote.sh) define the folder and rollout behavior. The redirect test suite covers the destination, environment isolation, label validation and selection writes.
- [The PR-close workflow](../.github/workflows/cleanup-preview.yml) passes the preview resources to the cleanup script. The cleanup test asserts that only that folder is deleted.
- [The README](../README.md), [script contract](../scripts/EGM.md), and the active OpenSpec deployment specs record these decisions for future changes. Other proposed features in those changes remain separate.
- Run `npm run test:redirects`, Terraform formatting and validation, and OpenSpec validation before rollout. A provider startup failure leaves Terraform validation pending.
