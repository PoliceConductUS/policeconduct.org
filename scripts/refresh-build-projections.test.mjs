import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const REFRESHED_AT = "2026-12-05 14:03:07.123456+00";
const PAGE_ROWS = [
  { path: "/tx/", page_type: "state", entity_kind: "state", entity_id: "tx" },
  {
    path: "/tx/austin/",
    page_type: "place",
    entity_kind: "place",
    entity_id: "a1",
  },
];

const run = async (t, { env = {}, fail = false } = {}) => {
  const cwd = path.resolve(
    await mkdtemp(path.join(tmpdir(), "refresh-build-")),
  );
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(path.join(cwd, "scripts"), { recursive: true });
  await mkdir(path.join(cwd, "src/lib"), { recursive: true });
  await copyFile(
    new URL("./refresh-build-projections.mjs", import.meta.url),
    path.join(cwd, "scripts/refresh-build-projections.mjs"),
  );
  await writeFile(path.join(cwd, "package.json"), '{"type":"module"}');
  await writeFile(
    path.join(cwd, "src/lib/db.js"),
    `import { appendFileSync } from "node:fs";
export const withDb = (run) => run({ query: async (sql, params) => {
  appendFileSync("queries.jsonl", JSON.stringify({ sql, params }) + "\\n");
  if (${JSON.stringify(fail)}) throw new Error("refresh failed");
  if (/refresh_site_projections/.test(sql)) return { rows: [{ refreshed_at: ${JSON.stringify(REFRESHED_AT)} }] };
  return { rows: ${JSON.stringify(PAGE_ROWS)} };
} });`,
  );
  const baseEnv = { ...process.env };
  delete baseEnv.SITE_AS_OF;
  delete baseEnv.RELEASE_ID;
  const result = spawnSync(
    process.execPath,
    ["scripts/refresh-build-projections.mjs"],
    { cwd, encoding: "utf8", env: { ...baseEnv, ...env } },
  );
  const queriesFile = path.join(cwd, "queries.jsonl");
  const queries = existsSync(queriesFile)
    ? (await readFile(queriesFile, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
    : [];
  return { result, queries, cwd };
};

test("calls the refresh with SITE_AS_OF", async (t) => {
  const { result, queries } = await run(t, {
    env: { SITE_AS_OF: "2026-12-03" },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    queries[0].sql,
    "select public.refresh_site_projections($1)::text as refreshed_at",
  );
  assert.deepEqual(queries[0].params, ["2026-12-03"]);
});

test("defaults to the UTC date", async (t) => {
  const { result, queries } = await run(t);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(queries[0].params, [new Date().toISOString().slice(0, 10)]);
});

test("writes release files when RELEASE_ID is set", async (t) => {
  const { result, cwd } = await run(t, { env: { RELEASE_ID: "abc" } });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    await readFile(path.join(cwd, ".release/refreshed-at"), "utf8"),
    `${REFRESHED_AT}\n`,
  );
  assert.deepEqual(
    JSON.parse(
      await readFile(path.join(cwd, ".release/page-path.json"), "utf8"),
    ),
    PAGE_ROWS,
  );
});

test("writes no release files without RELEASE_ID", async (t) => {
  const { result, cwd } = await run(t);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(path.join(cwd, ".release")), false);
});

test("a refresh error writes no release files", async (t) => {
  const { result, cwd } = await run(t, {
    env: { RELEASE_ID: "abc" },
    fail: true,
  });
  assert.notEqual(result.status, 0);
  assert.equal(existsSync(path.join(cwd, ".release/refreshed-at")), false);
  assert.equal(existsSync(path.join(cwd, ".release/page-path.json")), false);
});

test("reads no dropped table", async (t) => {
  const { queries } = await run(t, { env: { RELEASE_ID: "abc" } });
  for (const { sql } of queries)
    assert.doesNotMatch(
      sql,
      /build_page_payload|agency_zip_index|location_path_closure/,
    );
});
