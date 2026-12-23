# Verification

- Two unit tests in `tests/e2e/arrest-income.spec.ts` covered range boundaries with month filtering and a matched arrest with no estimate. One render test checked headings, counts, percentages, Unknown, Total, and that no diagnostic table renders, and asserted no horizontal overflow at 1280px and 390px using component styles only. These tests were removed with `src/lib/data/arrest-income.js` by the separate site-decisions code change; new tests are scheduled in tasks.md.
- Astro type checking: zero errors, zero warnings, three existing hints (before the site-decisions code change).
- Scoped ESLint and git diff whitespace checks passed (before the site-decisions code change).
- OpenSpec, 2026-11-22, after the round 2 edits: `npx openspec validate show-neighborhood-income --strict` reports "Change 'show-neighborhood-income' is valid".
- Local agency_arrest_profile query returned zero rows. Actual personnel comparisons cannot yet be verified against local imported data. No data reset or database mutation was performed.
- Full npm test (before the site-decisions code change): 217 non-browser tests passed. Browser suite: 85 passed, 35 failed, 1 skipped, 34 did not run. Failures include missing local arrest/agency/personnel fixtures; other failures have not been individually diagnosed. Full suite is not green.

## Website tasks checked on 2026-12-23

Branch `personnel-section-order` (policeconduct.org).

- Stored income rows: not in the local database. `select table_schema || '.' || table_name || '.' || column_name from information_schema.columns where table_schema = 'public' and (table_name ilike '%income%' or column_name ilike '%income%')` returned no rows; the only arrest tables are `arrest_profile` and `agency_arrest_profile`. The task "read the stored income rows" and every task that edits the income table or its note stay open.
- `src/components/PersonnelArrestProfiles.astro` renders no income table and no income-table note today, and "Agency Percentage" appears nowhere in `src`. The tasks for the `--` zero denominator, the "Share of agency arrests" header and info button, the Total-row sentences, the comparison-months line and the income wording all edit that table or note, so none was done.
- Removed sentence: "Residential tracts describe home neighborhoods, not arrest locations or personal income." was still rendered and is removed. `tests/e2e/personnel-arrest-profiles.spec.ts` "personnel page displays every recorded arrest row and share" asserts that the section keeps the beats sentence and has no "Residential tracts" text.
- `src/lib/data/EGM.md`: `grep -n "Expected one agency comparison\|Income counts do not cover" src/lib/data/EGM.md` finds nothing. The file was already corrected; nothing changed for this task.
- `mise exec -- npm run validate` on `84c7218a72e2dfb0fc25b672798f1b79351e59cb` exited 0 (2026-12-23); `tests/e2e/personnel-arrest-profiles.spec.ts` passed all of its tests. The task "After the data restore, run the full `npm run validate`" stays open, because the data restore has not happened.
