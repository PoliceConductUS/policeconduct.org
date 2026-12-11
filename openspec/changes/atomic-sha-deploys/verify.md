# Verification

## Route coverage adjustment

Scope: the approved route coverage rule change only. This does not verify the rebuild, preview, or lifecycle work in `tasks.md` sections 2-6.

- Ten executable fixture tests pass, exercising the actual checker with local sitemaps and redirect maps. Before implementation, the accounted intake-gap test failed because the checker rejected the missing profile.
- Covered: exact absence accounting, unaccounted gaps, child/other-path gaps, returning profiles, valid redirects, invalid destinations, redirect chains, invalid entries, missing lists, and malformed JSON.
- Changed JavaScript files pass ESLint; OpenSpec validation passes all seven items; `git diff --check` passes.
- The follow-up fixes all 14 reported ESLint errors: browser globals for mockup scripts, documented CloudFront handler entry points, and unused bindings. The full `npm run lint` command now passes both JavaScript and SQL lint.
- Aggregate validation passes formatting, lint, type checking, shell validation, schema validation (32 tables), OpenSpec checks, and all ten route tests. Browser tests expose existing failures, including hardcoded old profile/report URLs and page assertions. The run was stopped after those failures; full validation is not established.
- `npm run doctor` reports missing Homebrew dependencies and local setup needs.
- The redirect checker now reads the actual generated inventory object (`{ redirects: [...] }`). Tests reproduce the previously ignored redirects using that format and pass after the fix.
- Production sitemaps were captured and compared to current database-backed personnel routes. `route-absences.json` contains 105 currently unmatched profiles; all are unique, published paths absent from the current route set. Ten replacement identities remain unresolved, and 129,924 exact-ID records had changed slugs. See `docs/route-reconciliation-2026-09-20.md`.
- The full rebuild was stopped pending the slug decision. The resulting partial `dist/` is not release-ready and must not be deployed. Whole-site sitemap coverage and live 404/redirect behavior remain unverified.
- The owner has since decided that published slugs never change (owner decisions, round 1, Q3). The published slugs must be kept; the changed slugs are not to be redirected.
- No deployment or live HTTP verification was performed.

Follow-up identity review removed one profile from the absence list after finding a same-agency profile with a spelling variant of the name. The prior exact-name comparison was incomplete; remaining absences are preliminary unmatched records, not proof that the people are absent under every possible name variant.

## Deployment guard follow-up

Eight isolated executable deployment fixtures failed before the guard was added and pass afterward. They exercised the preview and production deploy paths, with and without `--skip-build`, with failing and passing coverage checks. Those paths are now one command, `npm run deploy -- <environment>`. Failed checks exit before any AWS or redirect-loader call; passing checks follow the build where applicable and precede the upload script. Fixtures use fake npm, AWS, and Node commands and never contact cloud services.

Focused verification passed at the time: all 80 redirect tests (including eight deployment guard fixtures), ESLint for both changed test files, shell syntax validation, OpenSpec validation for this change, formatting, and `git diff --check`. The commit and exit codes of those runs were not recorded.

## Preview build and redirect files, 2026-12-10

Commit `01c44ce5570f7e9c1d7a08b79014b20aabc693f4`, PR 58.

- `npm run validate`: exit 0; 593 unit tests and 285 Playwright tests passed, 0 skipped, no warnings.
- `PR_NUMBER=58 npm run deploy -- preview`: exit 0 in 1 h 44 min. `pr-58.preview.policeconduct.org` serves this commit in `data-release-id`.
- `npm run redirects:build:preview -- 58`: exit 0 in 2 min 33 s. 25,647 redirects, all carried; 0 added, 0 with a new target, 0 dropped, nothing asked. The bucket holds 25,647 empty files and the list in `pr-58/redirect/`. The run printed an AWS SDK warning for each empty file; the script now sends `ContentLength: 0`, which stops it.
- Of the 175,293 paths in the production sitemap, 184 have no page in this build: 160 are in `route-absences.json` and 24 are aged-out personnel pages. An earlier comparison the same day had 19 aged out. The other five belong to the U.S. Marshals Service office in San Antonio, whose last recorded employment ended on 2024-12-03 and passed the two-year Texas filing period.
- These files used the earlier layout (`pr-58/build/` and `pr-58/redirect/`), which the owner replaced the same day with one folder. They were never served as redirects.

## One folder on the preview, 2026-12-10

Commit `bef992f41af7f0b8224834fde52248eea9adad2c`, PR 58.

- `PR_NUMBER=58 npm run deploy -- preview`: exit 0 in 3 h 10 min. 25,647 redirects, all carried; 0 added, 0 dropped.
- Preview-only Terraform apply: 2 added, 4 changed, 1 destroyed (`pr-13/index.html`). No production resource changed.
- 200: `/`, `/about/` and `/tx/`, from this commit. 301: three paths from the redirect list, each with the stored target, both values of a repeated query key and no `x-amz-meta-redirect-location`. After a target change and an invalidation, a request with the earlier validators got a 301 to the new target. A replaced page was served. 404: a path with no file, `/.env`, `/api/.env`, `/api/forms/.env` and `/pr-58/index.html`. The 200, 301 and 404 all carry `X-Robots-Tag: noindex, nofollow`. `/api/forms/submit` answered `OPTIONS` with 204 and `PUT` with 405.
- First run, failed: a redirect requested with `Range: bytes=0-1023` returned 416 in place of the 301. Commit `0426e8a` makes the router remove `Range` for `.html` files. After its apply (1 changed, 0 destroyed), four redirects requested twice each with that header returned the 301 with the stored target and the query string, 8 of 8. A stylesheet requested with `Range: bytes=0-99` returned 206.
- Task 7.11: `npm run redirects:check` against `pr-58.preview.policeconduct.org`: 25,647 checked, 0 failed, in 1 h 31 min. It ran before the `Range` fix was applied.
- `gfn.preview.policeconduct.org`, which Google uses, returns 200 with the same page as before the change. `www` returns 200.
- The `KVS_ARN_PREVIEW` variable is deleted (1 destroyed). Left: the preview store. Terraform ties its deletion to the `A` and `AAAA` records of the bare `preview.<domain>` host, which needs the owner's approval.

## Final verification

Not yet run. Record for the final head: commit SHA, the redirect cutover steps, the first redirect build's counts and `r:` key counts (tasks 6.7 and 7.12), the live checks (tasks 7.1 and 7.12), `npm run test:redirects` and `npm run validate` with exit codes and test counts, and `npx openspec validate atomic-sha-deploys`.
