import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const MARKER = "builds/old-release/build/release.json";
const PAGES = ["old-release/index.html", "old-release/_redirect-map.json"];

for (const [label, args, stored, promoted] of [
  ["a complete release", ["promote", "old-release"], [MARKER, ...PAGES], true],
  [
    "a release that has only the old completion file",
    ["promote", "old-release"],
    ["builds/old-release/data/dynamic.json", ...PAGES],
    false,
  ],
  ["a release with no pages", ["promote", "old-release"], [MARKER], false],
  ["a path", ["promote", "../live"], [MARKER, ...PAGES], false],
  ["no folder", ["promote", ""], [MARKER, ...PAGES], false],
  ["a delete", ["delete", "old-release"], [MARKER, ...PAGES], false],
]) {
  test(`${label} ${promoted ? "can" : "cannot"} change the live release`, () => {
    const dir = mkdtempSync(join(tmpdir(), "manage-release-"));
    const log = join(dir, "calls");
    writeFileSync(log, "");
    writeFileSync(
      join(dir, "aws"),
      `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$CALL_LOG"
if [[ "$2" == head-object ]]; then
  while [[ "$1" != --key ]]; do shift; done
  [[ " $STORED " == *" $2 "* ]] || exit 254
fi
echo etag
`,
      { mode: 0o755 },
    );
    try {
      const result = spawnSync(
        process.execPath,
        [resolve("scripts/manage-release.mjs"), ...args],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: dir + ":" + process.env.PATH,
            CALL_LOG: log,
            STORED: stored.join(" "),
            S3_BUCKET: "site",
            RELEASE_DATA_BUCKET: "private",
            KVS_ARN: "store",
            CLOUDFRONT_DIST_ID: "dist",
          },
        },
      );
      const calls = readFileSync(log, "utf8");
      assert.equal(result.status === 0, promoted, result.stderr);
      assert.equal(calls.includes("update-keys"), promoted);
      assert.doesNotMatch(calls, /s3 rm/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
