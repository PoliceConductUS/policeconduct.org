import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const run = async (t, { file, row }) => {
  const cwd = path.resolve(
    await mkdtemp(path.join(tmpdir(), "verify-refresh-")),
  );
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(path.join(cwd, "scripts"), { recursive: true });
  await mkdir(path.join(cwd, "src/lib"), { recursive: true });
  await mkdir(path.join(cwd, ".release"), { recursive: true });
  await copyFile(
    new URL("./verify-refresh-unchanged.mjs", import.meta.url),
    path.join(cwd, "scripts/verify-refresh-unchanged.mjs"),
  );
  await writeFile(path.join(cwd, "package.json"), '{"type":"module"}');
  await writeFile(
    path.join(cwd, "src/lib/db.js"),
    `import { readFileSync } from "node:fs";
export const withDb = (run) =>
  run({
    query: async () => ({
      rows: [{ refreshed_at: readFileSync("row-refreshed-at", "utf8") }],
    }),
  });`,
  );
  await writeFile(path.join(cwd, "row-refreshed-at"), row);
  if (file !== undefined)
    await writeFile(path.join(cwd, ".release/refreshed-at"), file);
  return spawnSync(process.execPath, ["scripts/verify-refresh-unchanged.mjs"], {
    cwd,
    encoding: "utf8",
  });
};

test("equal refreshed-at passes", async (t) => {
  const result = await run(t, {
    file: "2026-12-05 14:03:07.123456+00\n",
    row: "2026-12-05 14:03:07.123456+00",
  });
  assert.equal(result.status, 0, result.stderr);
});

test("changed refreshed-at fails", async (t) => {
  const result = await run(t, {
    file: "2026-12-05 14:03:07.123456+00\n",
    row: "2026-12-05 14:09:41.654321+00",
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /2026-12-05 14:03:07\.123456\+00/);
  assert.match(result.stderr, /2026-12-05 14:09:41\.654321\+00/);
});

test("missing refreshed-at fails", async (t) => {
  const result = await run(t, {
    row: "2026-12-05 14:03:07.123456+00",
  });
  assert.notEqual(result.status, 0);
});
