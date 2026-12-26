# Verify

Final head: `<sha>` on branch `fix-licensing-authority-annotations`. Node
26.13.1 from `mise.toml`; `npm ci` from the lockfile. Fill this in when tasks
4.1 and 4.2 run on the final committed head.

## Before (uncommitted tree on 58e8b1f)

### Tests first

Four test definitions (six cases: the warning/error/correction loop makes
three) in `tests/e2e/data-annotations.spec.ts` ran before the code change: 5
failed and 1 passed. The case that passed was the canonical record-page test,
which checks for the annotation message; the old component also printed the
message. This is worked out from the test assertions; the run log was not
kept. All pass after it (18 of 18 in that file). Update the counts after the
tests in `tasks.md` sections 2 and 3 are added.

### `/tx/licensing-authority/`

- Before: a "Data notes" region (aria-label "Source data annotations") with 58
  annotations, each showing "Our warning (excluded_records):", the message,
  "Reported value:" with JSON such as `{"key":"509914","kind":"Agency"}`, and
  "Source: gov/texas/tcole · Record 509914".
- After, on that uncommitted tree: no annotation region and no
  `excluded_records` text on the page. The existing "Source data notes and
  downloads" link leads to `/tx/licensing-authority/data-annotations/`, which
  lists the annotations 50 per page with type filters and a CSV.

### An agency record page

`/tx/bosque-county/meridian/meridian-police-department-14d17e/` showed each
annotation as "Our correction: <message>" with no value, replacement, source,
record ID or evidence. The label changes to "Correction" in task 2.3.

## After (final committed head)

Task 4.1, 2026-12-23, on the full build of `4e09164e` (`RECAPTCHA_SITE_KEY=test-site-key mise exec -- npm run build`, exit 0), read from `dist/` in a browser that blocks every request that is not to `127.0.0.1`. Task 4.2 is recorded under `npm run validate` below.

- `/tx/licensing-authority/`: no "Source data annotations" region and no `excluded_records` text. One link, "Source data annotations and downloads", to `/tx/licensing-authority/data-annotations/`. Before: 58 annotations listed on the page, each with its field name, JSON value and source record.
- `/tx/licensing-authority/data-annotations/`: heading "Texas Commission on Law Enforcement: data annotations"; 50 rows on the first page and 7 page links for the 315 annotations filed on the authority; `data.csv` holds 315 rows; each record link on the page is the subpage itself. That link is `public.site_annotation.record_url` as intake stores it (task 3.3): 315 rows hold `/tx/licensing-authority/data-annotations/`.
- One agency record page, picked by `select s.record_url, count(*) from public.site_annotation s where s.entity_kind = 'Agency' and s.record_url is not null group by s.record_url order by s.record_url limit 1`: a "Data annotations" section with 2 annotations, each "<label>: <message>" (labels "Data error" and "Correction"), no details block, no reported value, source or record ID. Before: "Our correction: <message>".

## `npm run validate`

Two runs are recorded. Task 4.2 is checked on the second, on `84c7218`. First
run, recorded 2026-12-23:

- Head `2ba8ab72179aa719943ecad857c115685edeed18`, branch
  `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`).
  `npm ci` was not rerun and no migration was applied; the installed
  `node_modules` and the shared local database were used as they were.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types`
  (388 files, 0 errors, 0 warnings, 0 hints); `validate:shell`;
  `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0
  failed); `scan:personal-data` (1655 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0;
  `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects`
  141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0;
  `test:personal-data` 16/0/0; `test:data` 46/0/0; `test:coverage` 59/0/0;
  `test:e2e` 308 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0;
  `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was
  found") from e2e tests that request a path with no page on purpose; expected
  (owner, 2026-12-22). Two `console.error` lines come from tests that mock a
  failed form submission and a failed confirmation email. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built
  site was served; the search tests build their Pagefind index in the test.

### Run on `84c7218` (task 4.2)

Recorded 2026-12-23. Tasks 2.4, 6.4 and 6.8 are still open; each waits on
intake. Tasks 3.4 and 6.2 were open when this run was recorded and were closed
later the same day (see "Design drift fixed").

- Head `84c7218a72e2dfb0fc25b672798f1b79351e59cb`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0. No migration was applied; the shared local database was used as it was.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (390 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1657 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 46/0/0; `test:coverage` 59/0/0; `test:e2e` 318 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (8.7m)": one test in that file visits every case page with a stored summary. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the search tests build their Pagefind index in the test.
- CI: `gh pr checks 70` reported no checks for this branch when this was recorded.
- Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` and `tasks.md` files is the final head.

- 2026-12-23, after task 3.3 moved the link rule to intake and task 4.1 was recorded: `mise exec -- npm run validate` on `db20993e`: exit 0; `test:annotations` 19 passed; `test:e2e` 319 passed, 0 failed, 0 skipped. The full record is in `openspec/changes/fix-pr-checks/verify.md`.

## Carried-over INS-121 tasks

Task 5.1, policeconduct.org half: `npm run test:analytics-config` exited 0 (20
passed) at `2ba8ab72179aa719943ecad857c115685edeed18`; pull writes a temporary
file and renames it, and push is a separate command
(`scripts/analytics-config.mjs`). The section1983.org half is recorded under
"Design drift fixed". Task 5.2: `d6c17a6` is an ancestor of
`84c7218a72e2dfb0fc25b672798f1b79351e59cb` (`git merge-base --is-ancestor
d6c17a6 HEAD`), so the task 4.2 run on that head covers the code of PR #44.

## Labels (tasks 2.3 and 2.5)

Checked 2026-12-23 on branch `personnel-section-order`.

- `grep -rn "Our warning\|Our correction" src tests`: no output (exit 1).
- `grep -rni "data notes\|notes and downloads" src tests`: no output (exit 1).
- Task 2.3 was already in the code: `annotationNoteLabel` returned "Warning",
  "Data error" and "Correction" before this work. The new unit test
  "annotation labels come from the stored type" passed on its first run. The
  e2e test for `excluded_records` now also checks that the region holds no
  `excluded_records` and no `509914` text.
- Task 2.5: the e2e tests "active native annotations render in the public
  index and CSV", "record-page excluded_records annotations ..." and the two
  authority tests failed on the old labels, then passed after the change. The
  central `/data-annotations/` page title, heading and breadcrumb also say
  "Data annotations", so the grep finds nothing.

## Authority links and CSV (tasks 3.3, 3.5, 6.1)

- The code that task 3.3 names by line was replaced in PR #58:
  `resolveOwner` and `parent` no longer exist, and `collectDataAnnotations`
  reads `record_url` from the published `public.page_path` row of the record.
  Task 3.3 is done in `collectDataAnnotations`: an entry whose `entity_kind` is
  `LicensingAuthority` gets that path followed by `data-annotations/`.
- Owner, 2026-12-23, on that site-side rule: "Code moves to intake". Since
  `891939ed`, `collectDataAnnotations` reads `public.site_annotation.record_url`
  as stored (intake migration `20261223020000_site_annotation_record_url.sql`,
  applied to the shared local database) and joins no `page_path` row; the
  `LicensingAuthority` branch and the list of record kinds and page types are
  deleted. Read-only check on the shared database before the site change: for
  all 2,539 `site_annotation` rows, `record_url` equals what the site computed
  (0 differ). The unit test is now "the annotation collector reads record_url
  from site_annotation and builds no link" (19 of 19 pass in
  `npm run test:annotations`); the e2e test "record_url is set only for an
  attachment row with a published page" passes unchanged.
- The test "record_url is set only for an attachment row with a published
  page" (added in PR #58) expected the authority page path; it now expects the
  authority's data-annotations path.
- Tests seen failing first, then passing: unit "the annotation collector reads
  site_annotation and page_path, not build_page_payload" and "CSV cells that
  start with a formula character are exported as text"; e2e "licensing
  authority pages list no annotations and link to their paginated
  data-annotations page" and "authority data-annotations index lists only
  annotations on that authority and exports them all".
- `npm run test:annotations`: 19 passed, 0 failed.
  `npm run test:e2e -- tests/e2e/data-annotations.spec.ts`: 16 passed.

## Annotation messages (task 2.4)

Blocked, checked 2026-12-23. The local database has no
`public.data_annotation_message` table and `public.data_annotation` has no
`message_code` column. Intake `main` (`c1cd17a`) has no migration for either,
and intake's `supply-site-display-data` tasks 4.1 to 4.3 are open.

## Authority attachment (task 3.4)

Recorded as blocked earlier on 2026-12-23, because the task said every
annotation about a person carries `licensing_authority_id`. That premise is
gone; see "Design drift fixed" below. The counts recorded then still hold:
`public.data_annotation.licensing_authority_id` is set only on the 645 active
annotations attached to a licensing authority (315, 268 and 62 for the three
authorities) and is null on every active annotation about a person
(`LicenseAction` 80, `PersonnelEducation` 77, `Personnel` 75,
`AgencyPersonnel` 65).

## Build cost (task 6.3)

Measured 2026-12-23 on branch `personnel-section-order`, local database.

- Parts (a) and (b) of task 6.3 name code that PR #58 removed:
  `collectDataAnnotations` now runs one query and has no location-eligibility
  lookups and no per-kind owner lookups. Only part (c) changed code.
- There is no command that builds only `/data-annotations/`. The measurement
  is the work the two data-annotations routes do with `annotationPages`: for
  the central index and each authority, one call for the static paths and one
  call per generated page (254 pages over 2,539 entries). Each run is a fresh
  Node process that loads the entries with `collectDataAnnotations`, then
  times only those calls.
- Before (5 runs, ms): 207.1, 218.8, 221.1, 221.3, 226.7. Median 221.1.
- After (5 runs, ms): 2.5, 2.8, 2.9, 3.0, 3.0. Median 2.9.
- Output: the SHA-256 of the JSON of `collectDataAnnotations` output and of
  every `annotationPages` result is the same before and after
  (`b86a5203cbb39242` and `ccc0b9dddf2ed9ce`, first 16 hex characters).
- The saving is about 0.2 seconds per build.

## Dependency exception (task 6.9)

Checked 2026-12-23, after the 2026-12-10 date in the task. `npm ls
node-domexception` in `infrastructure/bootstrap-policeconduct/lambdas/forms-api`
after the `test:lambda` install (`npm ci --omit=dev`):

```text
├─┬ @google-cloud/recaptcha-enterprise@7.4.1
│ └─┬ google-gax@6.18.1
│   └─┬ node-fetch@3.3.2
│     └─┬ fetch-blob@3.2.0
│       └── node-domexception@3.0.0 deduped -> ./native-domexception
└── node-domexception@3.0.0 -> ./native-domexception
```

The exception is resolved. The deprecated `node-domexception@1.0.0` is no
longer installed: `package.json` overrides it with the local
`native-domexception` package, and `dependency-runtime.test.mjs` checks that it
is the runtime's own `DOMException`. No renewal is needed.

## Design drift fixed (owner ruling, 2026-12-23)

Owner, 2026-12-23: "design may have drifted, the goal is to bring the design inline with the current archatecture/implementation" and "fix design drift". Tasks 3.4, 3.5, 6.2, 6.3 and 6.4, `proposal.md`, `design.md` and the `public-data-annotations` delta now say what policeconduct.org does. No code changed. Task 3.3 and the text about where an authority's annotations link were left as they were; that rule is handled separately.

- Task 3.4. The first text followed the owner's first decision of 2026-11-22 ("annotations about a person attach to the licensing authority"). Intake `supply-site-display-data` `design.md` D11 records that the owner replaced it the same day ("link annotations prefer attaching to humans - if no human is a linked record then agency, then licensing authority page only"), and intake's tasks 4a.1 and 4a.2 are checked as superseded (read on intake branch `owner-list-fixes`, `7a7e010`). `public.site_annotation` in the shared local database gives each active annotation one `entity_kind` and `entity_id`, with `LicensingAuthority` only when `data_annotation.licensing_authority_id` is set. `select s.entity_kind, count(*), count(a.licensing_authority_id) from public.site_annotation s join public.data_annotation a on a.id = s.data_annotation_id group by 1` returns `Agency` 143 and 0, `CivilCase` 1450 and 0, `LicensingAuthority` 645 and 645, `LocationPath` 4 and 0, `Personnel` 297 and 0. No row has a `licensing_authority_id` that differs from its `entity_id`. `collectDataAnnotations` reads `entity_kind` and `entity_id` from that view, and `authorityAnnotations` keeps the entries whose `entity_kind` is `LicensingAuthority` and whose `canonical_id` is the authority's ID. The unit test "authority views list only annotations whose record is that authority" and the e2e test "authority data-annotations index lists only annotations on that authority and exports them all" cover it; both passed in the run on `84c7218` above.
- Task 3.5. Its last clause said the test selects the authority's entries with `authorityAnnotations`. The test selects them by `entity_kind` `LicensingAuthority` and `record_url`; the task now says so.
- Task 6.2. PR #58 removed the `kind === "Agency"` branch that built a URL from a location path and a slug. `collectDataAnnotations` now takes `record_url` from `page_path.path` of the published row whose `page_type` is `agency`, so there is one value and nothing to compare. The e2e test "record_url is set only for an attachment row with a published page" checks every entry, agencies included, against the published `page_path` rows.
- Task 6.3. Already checked. Its text now describes the measurement recorded under "Build cost (task 6.3)" (the `annotationPages` calls of the two routes; 221.1 ms before, 2.9 ms after) and drops parts (a) and (b), which named code PR #58 removed.
- Task 6.4 stays open for the regeneration. Its text no longer asks for the `parent` and `unownedKinds` exports or the per-kind owner test, because the site has no owner lookup. Checked 2026-12-23: the output of intake's `scripts/publish-data-annotation-contract.ts` on intake branch `owner-list-fixes` (`7a7e010`), written to a temporary file, differs from `src/lib/data/annotation-contract.json` (both formatted with Prettier) only by one added record kind, `AgencyAlternateName` (`public.agency_alternate_name`), which is not on intake `main`.
- Task 5.1, section1983.org half. `npm run test:analytics-config` on section1983.org `main` at `ba37e65ff55e041574841673a932556f4520bd60`: exit 0, 22 passed, 0 failed, 0 skipped (Node v26.15.1 from that repository's `mise.toml`). Its `scripts/analytics-config.mjs` pull writes `<destination>.<uuid>.tmp` and renames it, and `analytics:push` is a separate command (`scripts/analytics.sh`). The policeconduct.org SHA is the validated head recorded below.

### Run on `5ff27ce` (after the design drift fix)

- Head `5ff27cece401d356bb9df5b79db07b280c83eb2a`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0; `npm ls` exits 0. No migration was applied; the shared local database was used as it was.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (395 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1663 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 52/0/0; `test:coverage` 59/0/0; `test:e2e` 319 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (9.3m)": one test in that file visits every case page with a stored summary. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the 15 tests of `tests/e2e/site-search.spec.ts` ran and passed, and the masthead tests build their Pagefind index in the test.
- CI: `gh pr checks 70` reported no checks. PR #70's base is `release-e79d54c-evidence`, and the CodeQL, Personal Data Scan and Code Coverage workflows run only for pull requests to `main` and pushes to `main`.
- Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` files is the final head.
- Task 5.1: `test:analytics-config` passed 20 of 20 on this head (policeconduct.org), and 22 of 22 on section1983.org `main` at `ba37e65ff55e041574841673a932556f4520bd60`.
