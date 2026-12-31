---
name: release-prod
description: Build main and release it to production, then check the new release folder and the live site.
disable-model-invocation: true
---

Release the current `main` commit to production. See "Production Deploy" and
"Deployment folders" in `README.md` for how a release is stored.

## Rules

- Run from the `main` folder only. `main` must be clean and equal to
  `origin/main`.
- Nothing may edit the `main` folder while the deploy runs.
- A production release always goes into a new folder. When
  `scripts/require-new-release-folder.sh` stops the deploy because the commit
  already has a folder, stop and report it. Do not work around the check.
- The build reads the shared local database on `127.0.0.1:54322`. Do not start
  the deploy while an intake `data up`, `data reset` or another build is
  running against it.
- Never claim a release without the checks in step 4.

## Steps

1. `git fetch`, then confirm `main` is clean and at `origin/main`. Record the
   commit. Confirm the database accepts connections and nothing else is loading
   or rebuilding it.
2. Run `mise exec -- npm run deploy -- prod` as a tracked background task, with
   its output in a log file outside the repository. Wait for it to finish; do
   not poll.
3. On a non-zero exit, read the log, report the failing stage and its error, and
   stop. Do not retry with `--skip-build` unless the build itself completed.
4. On exit 0, check and report:
   - the release folder for the commit exists and its `release.json` is present;
   - `https://www.policeconduct.org/` and one deep page return 200, and the
     page's `data-release-id` is the new release;
   - `https://gfn.preview.policeconduct.org/` returns 200;
   - `main` is still clean.
5. When the live site still shows the earlier release, say so and give the
   promote command, `npm run deploy:promote -- <release-id>`. Run it only when
   the owner asks.
6. Delete the log file.

Report the commit, the exit status, the release id, the checks from step 4, and
anything that was not tested.
