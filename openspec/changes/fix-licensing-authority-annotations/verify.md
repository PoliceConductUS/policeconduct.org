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

Pending tasks 4.1 and 4.2.

## `npm run validate`

Pending task 4.2 on the final committed head: SHA, Node version, exit code,
stage results, test counts and skip count.

## Carried-over INS-121 tasks

Pending tasks 5.1 and 5.2: the section1983.org `main` SHA, the
`npm run test:analytics-config` command and exit code on both sites, and the
note that task 4.2 covers `d6c17a6`.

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

Pending: the output of the message-code query in task 2.4, one row per active
message code with its stored message.

## Authority attachment (task 3.4)

Pending: the count of active annotations with a `licensing_authority_id`, per
authority, and the e2e result that each appears in its authority's subpage CSV.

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
