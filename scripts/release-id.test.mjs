import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const releaseIdModule = pathToFileURL(
  fileURLToPath(new URL("../src/lib/release-id.js", import.meta.url)),
).href;

test("a build with no release ID and no git commit fails", () => {
  const emptyDirectory = mkdtempSync(path.join(tmpdir(), "release-id-"));
  try {
    const env = { ...process.env };
    for (const name of Object.keys(env)) {
      if (name === "RELEASE_ID" || name.startsWith("GIT_")) delete env[name];
    }
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "--eval",
        `await import(${JSON.stringify(releaseIdModule)});`,
      ],
      { cwd: emptyDirectory, env, encoding: "utf8" },
    );
    assert.equal(result.error, undefined);
    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stderr, /git rev-parse HEAD|not a git repository/);
  } finally {
    rmSync(emptyDirectory, { recursive: true, force: true });
  }
});
