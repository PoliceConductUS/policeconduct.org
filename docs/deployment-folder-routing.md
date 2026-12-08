# Deployment folder routing

## Problem

The preview router originally required a stored selection for each hostname. Uploading `gfn/build/index.html` could still yield a 404 because the router stopped before S3 when the selection was absent. A later release-host proposal also called for resolving labels through a store.

## Scope

Make preview and release URLs predictable from the S3 layout. Keep production promotion and rollback. Forms authorization and the redirect transport are separate concerns and retain their existing behavior.

## Host contract

| Host                                 | S3 bucket | Folder selector                                                                                           |
| ------------------------------------ | --------- | --------------------------------------------------------------------------------------------------------- |
| `www.policeconduct.org`              | Site      | The production store's `current` key                                                                      |
| `policeconduct.org`                  | Site      | Redirects to `www` unless Terraform sets `www_record_mode` to `none`, which makes the apex read `current` |
| `<folder>.release.policeconduct.org` | Site      | The leftmost hostname label (`<folder>`)                                                                  |
| `<folder>.preview.policeconduct.org` | Preview   | The leftmost hostname label (`<folder>`)                                                                  |
| `preview.policeconduct.org`          | —         | No static site configured                                                                                 |

Folder labels contain 1–63 lowercase letters, digits and internal hyphens. The router lowercases the hostname. A shortened commit SHA selects the folder with that exact label. For example, `gfn.preview.policeconduct.org/` requests `gfn/build/index.html` unless a redirect or an HTML override applies. A missing folder reaches its distribution's shared 404 handling. A folder label does not bypass the request filters for paths such as `/data/`, `/gfn/build/`, or a path with a `..` segment. Bare `release.policeconduct.org` reaches CloudFront over TLS and returns 404 for pages. Named release and preview hosts return a deny-all `robots.txt`.

`main.preview.policeconduct.org` is a named preview. The bare `preview.policeconduct.org` address returns 404 for static pages. A `pr-<number>` label shares that pull request's cleanup lifecycle even when supplied through `PREVIEW_NAME`. Both bare hostnames return 404 for page requests. The table covers static requests. `/api/*` uses the existing API behaviors and allowed origins. Forms API requests must satisfy the existing origin allowlist.

The same folder layout applies in both buckets.

| Prefix               | Contents                           |
| -------------------- | ---------------------------------- |
| `<folder>/build/`    | HTML and public build assets       |
| `<folder>/override/` | Published HTML replacements        |
| `<folder>/redirect/` | The deployment's redirect manifest |

The preview and production distributions use separate S3 buckets and KeyValueStores. The request function chooses the folder, checks its redirect rules, then selects an HTML override or the normal build object. Only production reads the `current` selection key, which production promotion updates.

## Alternatives considered

- A lookup key for every preview could switch between fully uploaded builds, giving preview an atomic cutover and easy rollback. It would require every named preview to have a correctly populated selector. That requirement caused the original failure and conflicts with direct folder URLs.
- A short-SHA index could provide shorter links and hide releases absent from the index. It would need collision handling, backfills and a withdrawal process. Exact folder names avoid that dependency. Production keeps its one selection key for the stable public hostname.

## Risks and mitigations

- A wildcard release host can expose any valid folder with public build objects, including older builds and builds still uploading. Inventory existing folders before enabling the wildcard. Publish only artifacts suitable for public access to served prefixes. Keep private or unpublished artifacts outside those prefixes. This design adds no per-release withdrawal control.
- A named preview is updated in place. Run one upload or cleanup at a time for a folder. A failed upload can leave mixed content until the same completed build is uploaded again. Production retains versioned folders and a single promotion step.
- Redirect rules remain subject to store capacity. A migration that temporarily needs both the existing and new keys must fit the documented 5 MiB store limit before the preview router is switched.

## Detailed Implementation Plan

1. The [CloudFront request function](../infrastructure/bootstrap-policeconduct/functions/router.js) selects the folder according to the table. Existing path normalization, canonical redirects, redirect matching, HTML overrides, and preview indexing protection apply. [Terraform](../infrastructure/bootstrap-policeconduct/main.tf) associates the bare and wildcard release hostnames with the site distribution and adds both release names to the shared site ACM certificate and creates DNS aliases. Preview keeps its distribution and bucket.
2. [Upload](../scripts/upload-release.sh) keeps the production site's commit folder and publishes preview content into the label's `build/` folder. Preview upload replaces stale build files in that prefix and preserves overrides. Private form and build records stay addressed by commit so shared preview records remain usable. Each deploy uploads to the buckets for its target environment.
3. [Publication](../scripts/promote.sh) saves `<folder>/redirect/_redirect-map.json`, loads its redirect rules, updates the bucket's shared `404.html` from the deployed folder, and requests a `/*` invalidation. It writes the ETag-guarded `current` key for production only. A preview upload updates a live folder in place, so readers can see a partial update during a failed or ongoing upload. Retry the same completed build to finish an interrupted update. Production retains separate commit folders for promotion and rollback.
4. [PR close cleanup](../scripts/cleanup-preview.mjs) removes current objects under the exact public `pr-<number>/` prefix in the versioned preview bucket and clears its `r:` and `o:` keys, and invalidates the preview distribution. Shared private commit records and other preview folders are preserved. Retry the cleanup after a partial failure.
5. Stage and verify the cutover:
   - Inventory public site-bucket folders before enabling release wildcard DNS. Move material that must remain private outside the served prefixes. The Terraform plan should keep the old site certificate attached until ACM issues the replacement that covers the release wildcard.
   - Pause preview publishers and PR-close cleanup. Capture the old preview keys and their selected folders. Preserve the old bare preview selection for rollback. Since the previous router shared `current:main` between bare preview and `main.preview`, stage it only if its source is independently confirmed to be a named `main` preview.
   - Compare each planned destination with all old object and key prefixes. Stop on a destination that would change a different active legacy folder. Copy each `<old-folder>/build/` and `<old-folder>/override/` to the same subfolder under `<label>/`, preserving object metadata. Save the redirect manifest in `<label>/redirect/`. Copy existing `r:<old-folder>:/` and `o:<old-folder>:/` records into `r:<label>:/` and `o:<label>:/`, preserving existing keys needed for rollback. Check the combined redirect-store size against 5 MiB before writing. A capacity failure blocks cutover until the migration sequence or storage is resolved.
   - Once staging and the approved Terraform plan pass, apply the preview routing and release wildcard changes from the release checkout. Invalidate both affected distributions. Wait for CloudFront deployment and cache invalidations before checking apex, `www`, `gfn.preview.policeconduct.org`, 404 on bare preview and bare release, a migrated redirect and override, and valid and missing release labels. Resume preview publishing and cleanup after those checks pass.
   - On failure, keep writers paused and restore the prior preview function, deploy scripts, and PR-close cleanup together. Check the restored routes, then run a disposable deploy and cleanup before resuming. If release aliases must be rolled back, remove the bare and wildcard release aliases and restore the previous site certificate with Terraform if the certificate change also needs reverting.
   - Retain the old preview objects and keys while rollback remains an option. After ending that window, remove obsolete keys only after checking that no live folder uses their namespace.
6. The [routing tests](../scripts/cloudfront-router.test.mjs) cover exact folder selection with absent or stale pointer keys, lookups scoped by folder, and preservation of production `current`. The [deploy tests](../scripts/load-redirects.test.mjs) assert upload destinations, the redirect manifest location, and that only production writes a selection key. The [cleanup tests](../scripts/deploy-release-guard.test.mjs) assert exact PR scope.

## Files and verification

- Terraform and its shared viewer-request function define the host mapping. The router tests assert direct preview and release routing, the DNS label limit, and the production `current` selection.
- [The deploy entry point](../scripts/deploy.sh), [upload](../scripts/upload-release.sh) and [publication](../scripts/promote.sh) define the folder and rollout behavior. The redirect test suite covers the destination, environment isolation, label validation and selection writes.
- [The PR-close workflow](../.github/workflows/cleanup-preview.yml) passes the preview resources to the cleanup script. The cleanup test asserts paginated key deletion and protects neighboring PR folders and key namespaces.
- [The README](../README.md), [script contract](../scripts/EGM.md), and the active OpenSpec deployment specs record these decisions for future changes. Other proposed features in those changes remain separate.
- Run `node --test scripts/cloudfront-router.test.mjs scripts/deploy-release-guard.test.mjs scripts/load-redirects.test.mjs scripts/manage-release.test.mjs`, Terraform formatting and validation, and OpenSpec validation before rollout. A provider startup failure leaves Terraform validation pending.
