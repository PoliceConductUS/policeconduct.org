# Verification: agency-staff-other-job-cases

## Head

- Validated head: `7358a7e` on branch `ddl-openspec`. Worktree clean when `npm run validate` ran. The only later commit records this file and ticks task 4.8.
- Build head: `1cefa27`. The commits after it change only `tasks.md` and `tests/e2e/civil-cases.spec.ts` (a test time budget), so `src/` and `scripts/` are the same at `7358a7e`.
- Runtime: Node 26.13.1 (`mise.toml`). `npm ci` ran in this worktree before `npm run validate`; `npm ls --depth=0` reports no missing or invalid packages.
- Environment: `SITE_AS_OF=2026-12-03`, `DATABASE_URL` from the intake `.env` (shared local database, read-only use), `INTAKE_WORKSPACE` set to the dev workspace.

## Commits

| Commit    | What                                                                                                        | Tasks                            |
| --------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `9343e05` | Loader reads `site_agency_staff_other_civil_case` and `site_civil_case_personnel`; pure builder; unit tests | 1.1, 1.2, 1.3, 1.6               |
| `f2eb378` | Agency page block, civil-cases page section, one page control; e2e and render tests                         | 2.1, 2.2, 3.1, 3.2, 4.1-4.3, 4.5 |
| `9737a73` | e2e: agency pages link each published own case to its `page_path` path (re-review Important 1)              | —                                |
| `f1e9542` | Agency detail fails on a missing state, area or place path (re-review Minor 2)                              | —                                |
| `c2025ce` | No browse-all line where no list page is published, e.g. `/federal/` (re-review Minor 4)                    | —                                |
| `b3d91e7` | Drop `listPublished`; routes read `listPath` (re-review Minor 1)                                            | —                                |
| `e66a3bc` | release-hosts verify.md step 12: targeted rollback (re-review Important 2, Minor 5)                         | —                                |
| `1cefa27` | AGENTS.md civil-case Agency bullet                                                                          | 4.6                              |
| `4ef9669` | Tick tasks                                                                                                  | —                                |
| `7358a7e` | 300 s budget for the two tests that open `civil-cases/page/N/` in `astro dev`                               | 4.8                              |

Task 1.3: page 1 of the civil-cases page already came from the published `page_path` topic row (`agencyTopicPageJoinSql`), which intake's `site_topic_page` reads; no site change was needed. Task 4.4 (EGM.md contracts): see "EGM.md contracts (task 4.4)" below.

## Links follow page_path

Every link the new section renders comes from the related row's own published `page_path` row (`entity_kind`, `entity_id`, its own `page_type`, `status = 'published'`): the case (`civil_case`), the staff member (`personnel`) and the case agency (`agency`). A row without one renders as text. The agency page's "View all" link renders only when the agency's `civil-cases/` topic row is published.

## Test first

- Unit (`src/lib/data/agency-civil-case-rows.test.mjs`, 13 tests): failed before the builder existed (missing exports), then passed.
- e2e: the six other-jobs tests and the own-case link test (`tests/e2e/civil-cases.spec.ts`) and the `/federal/` browse check (`tests/e2e/federal-parent-links.spec.ts`) ran against the committed pre-UI pages with the data layer in place: 7 failed, and "agency page with no other-jobs cases shows no other-jobs block" passed, as it must. After the UI: all pass.
- The e2e oracle reads `civil_case_personnel`, `agency_personnel`, `agency` and `page_path`. It does not read `site_agency_staff_other_civil_case` or any other view the loader reads.

## Data checks (read-only)

- `site_agency_staff_other_civil_case`: 148 rows. The loader's left joins give 153 link rows for them, with no missing person, case or case agency. No link names the agency itself (the view excludes cases linked to the agency's own `agency_personnel` rows).
- Selection counts for the e2e tests: own ≥ 1 and other ≥ 1: 30 agencies; a case linked through other jobs to ≥ 2 staff of one agency: 2; own = 0 and other ≥ 1: 86; own list on more pages than the other-jobs list: 1; other-jobs list on more pages than the own list: 0 (largest other-jobs list is 4 cases).

## Build

- Command: `SITE_AS_OF=2026-12-03 npm run build` at `1cefa27`. Exit 0, no build warnings, no inline CSS, critical CSS present. Build time 69 min 27 s.
- Empty-table check, published `page_path` topic rows for agency `civil-cases/` joined with `dist/`: 337 pages (221 own cases only, 86 other-jobs only, 30 both, 0 neither); 0 missing from `dist/`; 0 render an empty table; each page shows the own section exactly when the agency has own cases and the other-jobs section exactly when it has other-jobs cases.
- Example: `dist/mn/hennepin-county/minneapolis/metropolitan-transit-police-department-9zc2gs/civil-cases/index.html` states "0 civil cases tied to this agency's personnel records." and lists 3 cases under "Cases from staff members' other jobs".
- Internal links on the 338 built agency `civil-cases/` pages (337 page 1 plus one page 2) and the 116 agency pages with the block: 22477 links, 0 point to a page that was not built.

## Redirect coverage

`npm run validate:redirects`: exit 0. 175293 prior URLs, 175242 current routes, 23232 redirects, 151 prior URLs accounted for as absent.

## Command: `npm run validate`

Run on `7358a7e`. Exit code 0.

| Stage                       | Result                                   |
| --------------------------- | ---------------------------------------- |
| `format:check`              | pass                                     |
| `lint` (eslint, sqlfluff)   | pass, no findings                        |
| `validate:types`            | 363 files, 0 errors, 0 warnings, 0 hints |
| `validate:shell`            | pass                                     |
| `validate:schema`           | pass, 36 public tables                   |
| `validate:openspec`         | 51 passed, 0 failed                      |
| `scan:personal-data`        | 1635 files, 0 findings                   |
| `test` (node --test suites) | 608 tests, 608 pass, 0 fail, 0 skipped   |
| `test:e2e`                  | 279 passed, 0 failed, 0 skipped, 0 flaky |

The previous run, on `4ef9669`, failed two tests: "later pages follow the longer list" and "agency pages link each published own case to its page_path" timed out at 60 s on their first request to an agency `civil-cases/page/2/` in `astro dev`. That request runs the route's `getStaticPaths`, which loads every agency with a civil-cases page (unchanged from before this change). Both tests now have a 300 s budget, as `internal-links.spec.ts` has; no assertion changed.

## Warnings and dispositions

- Build: none.
- `npm run validate`: the `[console.error]` and `router` `warn` lines come from tests that mock a failed form submission and from 404 tests that request unbuilt paths. They are expected output of those tests.

## Open items

- Spec scenario "Other-jobs list longer than the own list": no agency in the data has it (largest other-jobs list: 4). `lastAgencyCivilCasesPage` covers it in unit tests, and the e2e test covers the reverse case (own list longer). An e2e check for this direction has no data today.

## EGM.md contracts (task 4.4)

Checked 2026-12-23 on branch `personnel-section-order`. The page contracts are named `_EGM.md`, not `EGM.md`.

- The contracts already state this change: `src/EGM.md` (the `rows.slice(pageStart, pageStart + PAGE_SIZE)` citation), `src/components/EGM.md` (`AgencyCivilCasesPage`, `AgencyStaffOtherJobCases`), `src/lib/data/EGM.md` (`agency-civil-case-rows.ts`, `agency-detail.ts`, the `npm run test:data` list), the agency `_EGM.md`, `civil-cases/_EGM.md` and `civil-cases/page/_EGM.md`.
- `grep -rn "from other agencies are not listed" src` finds nothing. `civil-cases/_EGM.md` now says other-jobs cases appear only in their own section with their own count, never summed.
- Citation check (the loop in plan.md Task 5 Step 2) over the 31 contracts under `src/` and `scripts/` that cite a changed file: one `MISSING:` line, in `src/lib/data/EGM.md`, for `[release-news.ts:if (target !== null && key !== target) aliases[key] = target;]`. `release-news.ts` has no alias code, so that contract line was deleted. After the deletion the check prints no `MISSING:` line. `civil-cases/page/_EGM.md` printed its 11 `[...page].astro` citations.
- `src/lib/data/EGM.md`: the `npm run test:data` list also gained `src/lib/data-version.test.mjs`, which `package.json` runs in that group.
