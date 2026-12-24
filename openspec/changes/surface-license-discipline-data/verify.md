# Task 6.2a slice: agency discipline counts verification — October 5, 2026

Scope: approved agency-specific roster counts, positive distinct-record agency total, and profile discipline fragment. The full agency discipline record list (deferred to a separate change) and the other open tasks were not implemented.

- Red: data test failed because `counts.discipline` was absent; roster fixture failed because the count link was absent.
- Green: focused Playwright run passed 3/3 after implementation. Rollback-only fixtures cover repeated assignments, two linked agencies, and directly owned discipline without agency links. Roster fixture verifies plural/singular count links and omission of zero counts.
- `npm run validate`: exit 0; formatting, ESLint, SQL lint, Astro types (0 errors, 0 warnings, 3 hints), shell, schema (26 public tables), OpenSpec (16 passed), redirect and forms tests passed. Browser tests: 142 passed, 1 skipped.
- Final changed-file formatting, ESLint, OpenSpec validation and `git diff --check` passed.
- `npm run doctor` reported missing Brewfile tools. None is used by `npm run validate`, which exited 0, so no result above depends on them.

No full production build, deployment, or manual visual review was performed. No schema or persistent fixture data changes. On October 5, 2026 the local database had no `discipline_agency_personnel` rows (`select count(*) from public.discipline_agency_personnel`), so positive counts were verified with fixtures rather than live agency pages.

## OpenSpec structure after review round 1 — 2026-11-19

- `npx openspec validate surface-license-discipline-data --strict`: exit 0, "Change 'surface-license-discipline-data' is valid", no warnings. This checks document structure only; no code, build or tests ran.

## Tasks 4.2, 4.5, 6.1 and 7.4 — 2026-12-23

Branch `personnel-section-order` (policeconduct.org). No test in this section writes to the database: subjects are chosen by query at run time, and cases the stored data cannot hold use fixtures built in the test.

- 4.2. Red: against the loader before the change, `tests/e2e/personnel-licensing.spec.ts` failed 3 tests (`sortLicenseTimeline` did not exist, so the order test and the unparsable-date test failed, and the stored-order test failed on two actions with the same date). Green: all pass after the change. `rg -n "normalizeLicense|STATUS_DISPLAY|trimOrNull|\?\? \"\"" src/lib/data/licensing.ts` returns nothing. `public.authority_license.licensing_authority_id` and `public.licensing_authority.name` are `not null` in the local database, so no stored license lacks an authority; the "no Issued by" and "no pill" cases are covered by the component fixture.
- 4.5 and 6.1. Red: `tests/e2e/agency-roster-license.spec.ts` failed 4 of 4 before the change. Green: 4 of 4 after. The roster loader left-joins `public.agency_personnel`, `public.license` and `public.authority_license` from each `public.site_assignment` row. `agency_personnel.license_id` has a foreign key to `license(id)`, so the stored data cannot hold a dangling link; the test calls the exported `rosterLicense` with a fixture row and expects the error that names the `agency_personnel.id`.
- 7.4. `tests/e2e/personnel-licensing.spec.ts` has 5 tests. Subject queries:
  - Stored order and ties: `select l.personnel_id, page.path from public.license l join public.license_action a on a.license_id = l.id join public.page_path page on page.page_type = 'personnel' and page.entity_kind = 'Personnel' and page.entity_id = l.personnel_id and page.status = 'published' where a.action_date is not null group by l.personnel_id, page.path, a.action_date having count(distinct l.id) > 1 order by l.personnel_id limit 1`.
  - First-8 disclosure: the same joins, `group by l.personnel_id, page.path having count(a.id) > 8 order by count(a.id), l.personnel_id limit 1`.
  - `select count(*) from public.license_action where action_date is null` returned 0, so "undated last" is tested with fixture entries through `sortLicenseTimeline`.
  - The page tests read the personnel page from the development server and compare it with the stored rows; they do not call `loadLicensingForPersonnel`, because that would fill its process-wide cache before the rollback-only test in `tests/e2e/personnel-post-data.spec.ts` runs in the same worker.
  - The pill assertion is the class one that 5.5a names (`personnel-status-pill`, never `personnel-status-pill--active`). The neutral colors and their contrast are not asserted, because 5.5a is open.

## `npm run validate` — 2026-12-23

- Head `84c7218a72e2dfb0fc25b672798f1b79351e59cb`, branch `personnel-section-order` (PR #70), clean tree. Node v26.15.1 (`mise.toml`). `mise exec -- npm ci` ran first and exited 0. No migration was applied; the shared local database was used as it was.
- Command: `mise exec -- npm run validate`, one command. Exit 0.
- Stages, each passed: `format:check`; `lint:es`; `lint:sql`; `validate:types` (390 files, 0 errors, 0 warnings, 0 hints); `validate:shell`; `validate:schema` (37 public tables); `validate:openspec` (53 passed, 0 failed); `scan:personal-data` (1657 files, 0 findings).
- Tests (pass/fail/skipped): `test:contacts` 2/0/0; `test:annotations` 19/0/0; `test:analytics-config` 20/0/0; `test:client` 63/0/0; `test:redirects` 141/0/0; `test:media` 3/0/0; `test:lambda` 81/0/0; `test:css` 8/0/0; `test:personal-data` 16/0/0; `test:data` 46/0/0; `test:coverage` 59/0/0; `test:e2e` 318 passed, 0 failed, 0 skipped, 0 flaky; `test:infra` 166/0/0; `test:audit` 16/0/0.
- Warnings: 63 Astro dev-server router warnings ("no matching static path was found") from e2e tests that request a path with no page on purpose; expected (owner, 2026-12-22). Two `console.error` lines come from tests that mock a failed form submission and a failed confirmation email. Playwright printed one hint, "Slow test file: tests/e2e/civil-cases.spec.ts (8.7m)": one test in that file visits every case page with a stored summary. No other warning.
- `scripts/run-e2e.mjs` started its own dev server on a free port. No built site was served; the search tests build their Pagefind index in the test.
- CI: `gh pr checks 70` reported no checks for this branch when this was recorded.
- Under the owner's ruling of 2026-12-22, this head plus later commits that change only `verify.md` and `tasks.md` files is the final head.
- Task 7.4: the 5 tests of `tests/e2e/personnel-licensing.spec.ts` and the 4 tests of `tests/e2e/agency-roster-license.spec.ts` are counted in the 318 and passed; none was skipped.

## Open tasks and why — 2026-12-23 (before the design drift fix below)

- 4.6 and 4.8: the code they name is gone. Task 8.1 removed `disciplineCount`, `disciplineLinksByPersonnelId`, `personnelDisciplineCount`, the `disciplineLinks` query and the agency discipline total with its sentence. The roster filter and `data-adverse-action-count` read `public.site_assignment.person_adverse_action_count`. One part of 4.6 still has code: the roster shows a name without a link (`roster-name--inert`) when the person has no published `page_path` row. Task 4.6 removed that branch under the old loader, where every roster person had a page; removing it now would link to nothing. Owner decision needed: keep the branch, or close 4.6 and 4.8 as superseded by 8.1.
- 4.7 and 5.5b: their intake prerequisites are not in the local database. `select table_name, column_name from information_schema.columns where table_schema = 'public' and (column_name ilike '%discipline_count%' or table_name ilike 'license_action_type%' or column_name ilike '%active%')` returned no rows.
- 5.5a: its premise does not hold. It says `.personnel-status-pill` is used only by the license card, but the hero "Status" pill in `src/pages/personnel/[slug]/index.astro` uses the same class (`tests/e2e/employment-status.spec.ts` reads it there). Making the class neutral as written would also turn the hero pill from green to neutral for every status. Owner decision needed: (a) both pills go neutral; (b) the hero pill keeps green under its own class and only the license pill goes neutral; (c) something else.
- 7.2 and 7.3: not run. Task 7.2 checks a discipline section and a `#discipline` anchor that task 8.1 removed, a roster discipline count that 8.1 removed, and the neutral pill of 5.5a. It cannot pass as written, and 7.3 runs after it. No full `npm run build` and no `npm run audit:a11y` ran in this batch.

## Design drift fixed (owner ruling, 2026-12-23)

Owner, 2026-12-23: "design may have drifted, the goal is to bring the design inline with the current archatecture/implementation" and "fix design drift". Tasks 4.3b, 4.6, 4.7, 4.8, 5.5a, 7.1, 7.2, 7.3 and 7.4, `design.md` and `plan.md` now say what policeconduct.org does. No code changed. Checked on branch `personnel-section-order` against the shared local database.

- 4.3b, checked as superseded. `select table_name from information_schema.tables where table_schema = 'public' and table_name ilike 'license_action%'` returns only `license_action`. `license_action.labels` and `agency_personnel.labels` exist; `src/lib/data/licensing.ts` reads `labels`, and `LicenseTimeline.astro` and `PersonnelAssignments.astro` show them with `RecordLabels`. `rg -n "license_action_type|actionTypeName|actionCategory|license-timeline-entry--" src scripts` finds nothing.
- 4.6, 4.7 and 4.8, checked as superseded by task 8.1. `rg -n "disciplineCount|disciplineLinksByPersonnelId|personnelDisciplineCount|disciplineLinks|tied to jobs at this agency|from public.discipline" src` finds nothing. The local database has no table whose name contains `discipline` and no column whose name contains `discipline`. `src/lib/data/agency-detail.ts` reads `sa.person_adverse_action_count`, and `src/components/AgencyPersonnelList.astro` renders `data-adverse-action-count` and the "With adverse actions" filter.
- 4.6, the roster link. The roster shows `<span class="roster-name roster-name--inert">` when a row has no `href`, which is when the person has no `published` `page_path` row. `publish-from-selected-agencies` requires it: "Rosters SHALL list every person with an `agency_personnel` row at the agency" (its `agency-browsing` delta), and a person without a published page has no page to link. The branch stays; the task text says so.
- 5.5a stays open; it needs code. Its text said `.personnel-status-pill` is used only by the license card. The hero "Status" pill in `src/pages/personnel/[slug]/index.astro` uses the same class, and one `:global(.personnel-status-pill)` rule styles both. `design.md` "Status pill color" scopes the owner's decision (Q30) to license status pills, so the task now changes the license card pill only and requires `tests/e2e/employment-status.spec.ts` to pass unchanged. `design.md` no longer says the hero pill was removed.
- 7.2 and 7.3 stay open; neither a full `npm run build` nor `npm run audit:a11y` has run. Their text now checks what task 8.1 left: the License history (`#license-history`), license action details ("Details" in `src/components/LicenseActionDetails.astro`), no Discipline section, and the roster's `data-adverse-action-count` with the "With adverse actions" filter.
- 7.1 and 7.4 were already checked; their Phase 2 clauses no longer name 4.3b or 4.7.
- `mise exec -- npm run validate` on `5ff27cece401d356bb9df5b79db07b280c83eb2a` (the commit that holds these text changes), 2026-12-23: exit 0; `validate:openspec` 53 passed, 0 failed; `test:e2e` 319 passed, 0 failed, 0 skipped. The full record is in `openspec/changes/fix-pr-checks/verify.md`.

## Whole-change verification

Not yet run. After tasks 5.5a, 7.2 and 7.3 are done and their tests pass, list each task 1.1-6.3, 7.1-7.4 and 8.1-8.2 here with the command run, its exit code and the test that covers it (tasks 1.x and 2.x shipped earlier; cite the `npm run validate` run on the final head as their evidence; tasks 4.3b, 4.6, 4.7 and 4.8 are superseded by 8.1), then record the Overall Decision from the bridge verify template (`openspec/schemas/superpowers-bridge/templates/verify.md`). Task 5.5b gets its own entry when it ships.

## Overall Decision

- [ ] PASS
- [ ] EXCEPTION REQUESTED
- [ ] FAIL

Pending whole-change verification.
