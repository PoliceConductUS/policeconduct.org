import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

function initializeRepository(dir) {
  writeFileSync(join(dir, ".gitignore"), "dist/\n.release/\ncalls\nbin/\n");
  const git = (...args) => {
    const result = spawnSync("/usr/bin/git", ["-C", dir, ...args], {
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git("init", "-b", "main");
  git("add", ".");
  git(
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-m",
    "fixture",
  );
  return git("rev-parse", "HEAD");
}

function deploy(
  args,
  {
    fail = "",
    previewName = "",
    marker = true,
    finderFile = false,
    existing = "",
  } = {},
) {
  const dir = mkdtempSync(join(resolve(tmpdir()), "redirect-deploy-"));
  try {
    for (const name of ["scripts", "dist", "bin", ".release", ".release/build"])
      mkdirSync(join(dir, name));
    for (const name of [
      "deploy.sh",
      "upload-release.sh",
      "require-new-release-folder.sh",
      "promote.sh",
      "release-files.mjs",
      "terraform-outputs.mjs",
    ]) {
      writeFileSync(
        join(dir, "scripts", name),
        readFileSync(resolve("scripts", name)),
      );
    }
    const releaseId = initializeRepository(dir);
    writeFileSync(join(dir, ".release/id"), releaseId);
    writeFileSync(
      join(dir, ".release/source.json"),
      JSON.stringify({
        commit: releaseId,
        branch: args[0] === "preview" ? "feature" : "main",
        pr: null,
      }),
    );
    if (marker) writeFileSync(join(dir, ".release/build/release.json"), "{}");
    writeFileSync(join(dir, "dist/index.html"), "content");
    const seal = spawnSync(
      process.execPath,
      ["scripts/release-files.mjs", "--record", releaseId],
      { cwd: dir },
    );
    assert.equal(seal.status, 0, seal.stderr.toString());
    if (finderFile) {
      writeFileSync(join(dir, "dist/.DS_Store"), "finder");
      mkdirSync(join(dir, ".release/build/data"), { recursive: true });
      writeFileSync(join(dir, ".release/build/data/.DS_Store"), "finder");
    }
    const log = join(dir, "calls");
    writeFileSync(log, "");
    // Each fake command logs its call. FAIL names the one call that fails.
    for (const [command, pass] of Object.entries({
      npm: "",
      // EXISTING names the one bucket whose release folder already exists.
      aws: 'if [[ "$1 $2" == "s3api list-objects-v2" ]]; then [[ -n "$EXISTING" && "$*" == *"--bucket $EXISTING "* ]] && echo 1 || echo 0; fi',
      node: 'if [[ "$1" == scripts/release-files.mjs || "$1" == scripts/terraform-outputs.mjs || "$1" == -e ]]; then exec "$TEST_NODE" "$@"; fi',
    }))
      writeFileSync(
        join(dir, "bin", command),
        `#!/usr/bin/env bash
${pass}
printf '%s\\n' "${command} $*" >> "$TEST_LOG"
if [[ -n "$FAIL" && "${command} $*" == *"$FAIL"* ]]; then exit 42; fi
`,
        { mode: 0o755 },
      );
    const result = spawnSync(
      "bash",
      [join(dir, "scripts", "deploy.sh"), ...args],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          // Shell startup files must not replace the fixture command PATH.
          BASH_ENV: "/dev/null",
          ENV: "/dev/null",
          PATH: `${dir}/bin:${process.env.PATH}`,
          TEST_NODE: process.execPath,
          TEST_LOG: log,
          FAIL: fail,
          EXISTING: existing,
          TMPDIR: dir,
          GIT_COMMIT_SHA: "0123456789ab",
          GIT_COMMIT_DIRTY: "false",
          RELEASE_DATA_BUCKET: "private-prod",
          S3_BUCKET: "prod",
          CLOUDFRONT_DIST_ID: "prod-dist",
          KVS_ARN: "prod-kvs",
          PR_NUMBER: "12",
          PREVIEW_NAME: previewName,
          // A production deploy must complete without preview outputs.
          ...(args[0] === "preview"
            ? {
                RELEASE_DATA_BUCKET_PREVIEW: "private-preview",
                S3_BUCKET_PREVIEW: "preview",
                CLOUDFRONT_DIST_PREVIEW: "preview-dist",
              }
            : {}),
          SYNC_MAX_ATTEMPTS: "1",
        },
      },
    );
    return {
      ...result,
      releaseId,
      calls: readFileSync(log, "utf8").trim().split("\n").filter(Boolean),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const derive = (target) =>
  `node scripts/build-redirects.mjs ${target} --derive`;
const write = (target) => `node scripts/build-redirects.mjs ${target} --write`;
// The search tests on the build in dist/, built by this deploy or before it.
const searchCheck = "npm run test:search:built";

for (const [args, folder, bucket, selected] of [
  [["preview"], () => "pr-12", "preview", false],
  [["preview", "--skip-build"], () => "pr-12", "preview", false],
  [["prod"], (id) => id, "prod", true],
  [["prod", "--skip-build"], (id) => id, "prod", true],
]) {
  test(`deploy ${args.join(" ")} uploads the site, then the private data, then publishes`, () => {
    const { releaseId, status, stderr, calls } = deploy(args);
    assert.equal(status, 0, stderr);
    const site = `s3://${bucket}/${folder(releaseId)}`;
    const target = selected ? releaseId : "--preview pr-12";
    const data = `s3://private-${bucket}/builds/${releaseId}/build/`;
    const folderCheck = selected
      ? [
          `aws s3api list-objects-v2 --bucket prod --prefix ${releaseId}/`,
          `aws s3api list-objects-v2 --bucket private-prod --prefix builds/${releaseId}/`,
        ]
      : [];
    const expected = [
      ...folderCheck,
      ...(args.includes("--skip-build") ? [] : ["npm run build"]),
      searchCheck,
      derive(target),
      ...folderCheck,
      `aws s3 sync dist/ ${site}/ --delete --exclude .prerender/* --exclude .DS_Store --exclude */.DS_Store`,
      write(target),
      `aws s3 sync .release/build/ ${data} --delete --exclude release.json --exclude .DS_Store --exclude */.DS_Store`,
      `aws s3 cp .release/build/release.json ${data}release.json`,
      `aws s3api head-object --bucket private-${bucket}`,
      `aws s3api head-object --bucket ${bucket} --key ${folder(releaseId)}/index.html`,
      `aws s3api head-object --bucket ${bucket} --key ${folder(releaseId)}/_redirect-map.json`,
      ...(selected
        ? [
            `aws s3 cp ${site}/404.html s3://prod/404.html`,
            "aws cloudfront-keyvaluestore describe-key-value-store",
            `aws cloudfront-keyvaluestore update-keys`,
          ]
        : []),
      `aws cloudfront create-invalidation --distribution-id ${bucket}-dist`,
    ];
    if (!selected)
      assert.ok(calls.every((call) => !call.includes("keyvaluestore")));
    // The daily job owns data/; a rebuild replaces build/ in full.
    assert.ok(
      calls.every((call) => !/\/data\/|--no-overwrite|dynamic/.test(call)),
    );
    assert.equal(calls.length, expected.length, calls.join("\n"));
    expected.forEach((start, index) =>
      assert.ok(calls[index].startsWith(start), `${calls[index]} | ${start}`),
    );
    if (selected) {
      assert.ok(calls.every((call) => !call.includes("preview")));
      assert.ok(
        calls.at(-2).includes(`[{"Key":"current","Value":"${releaseId}"}]`),
      );
    }
  });
}

for (const [fail, reached] of [
  ["--derive", "no upload"],
  ["s3 sync dist/", "no redirect write"],
  ["--write", "no promotion"],
  ["/_redirect-map.json", "no new release on www"],
]) {
  test(`production stops when "${fail}" fails: ${reached}`, () => {
    const { status, calls, stderr } = deploy(["prod", "--skip-build"], {
      fail,
    });
    assert.equal(status, 42, stderr);
    assert.ok(calls.at(-1).includes(fail));
    assert.ok(!calls.some((call) => call.includes("update-keys")));
  });
}

for (const args of [
  ["preview"],
  ["preview", "--skip-build"],
  ["prod"],
  ["prod", "--skip-build"],
]) {
  test(`deploy ${args.join(" ")} stops before the upload when the search tests on the build fail`, () => {
    const { status, calls, stderr } = deploy(args, { fail: searchCheck });
    assert.equal(status, 42, stderr);
    assert.equal(calls.at(-1), searchCheck);
    assert.equal(
      calls.includes("npm run build"),
      !args.includes("--skip-build"),
    );
    assert.ok(
      calls.every((call) => !/--derive|s3 sync|s3 cp|update-keys/.test(call)),
      calls.join("\n"),
    );
  });
}

for (const [existing, args] of [
  ["prod", ["prod"]],
  ["private-prod", ["prod"]],
  ["prod", ["prod", "--skip-build"]],
]) {
  test(`production never writes into an existing folder: ${existing} bucket, ${args.join(" ")}`, () => {
    const { status, stderr, calls } = deploy(args, { existing });
    assert.equal(status, 1);
    assert.match(
      stderr,
      /already exists\. A production release always goes into a new folder/,
    );
    assert.ok(
      calls.every(
        (call) => !/^npm |--derive|s3 sync|s3 cp|update-keys/.test(call),
      ),
      calls.join("\n"),
    );
  });
}

test("a preview reuses its folder without the production folder check", () => {
  const { status, stderr, calls } = deploy(["preview", "--skip-build"], {
    existing: "preview",
  });
  assert.equal(status, 0, stderr);
  assert.ok(calls.every((call) => !call.includes("list-objects-v2")));
});

test("a .DS_Store written after the build neither stops the deploy nor is uploaded", () => {
  const { status, stderr, calls } = deploy(["prod", "--skip-build"], {
    finderFile: true,
  });
  assert.equal(status, 0, stderr);
  for (const call of calls.filter((c) => c.startsWith("aws s3 sync ")))
    assert.ok(call.includes("--exclude .DS_Store --exclude */.DS_Store"), call);
});

test("a build without its completion record uploads nothing", () => {
  const { status, stderr, calls } = deploy(["preview", "--skip-build"], {
    marker: false,
  });
  assert.equal(status, 1);
  assert.match(stderr, /Incomplete release/);
  assert.deepEqual(calls, [searchCheck, derive("--preview pr-12")]);
});

test("a failed preview upload publishes nothing", () => {
  const { status, calls } = deploy(["preview", "--skip-build"], {
    fail: "s3 sync dist/",
  });
  assert.equal(status, 42);
  assert.deepEqual(calls.slice(0, -1), [
    searchCheck,
    derive("--preview pr-12"),
  ]);
});

test("a production dry run derives and checks redirects and writes nothing", () => {
  const { releaseId, status, stderr, calls } = deploy([
    "prod",
    "--skip-build",
    "--dry-run",
  ]);
  assert.equal(status, 0, stderr);
  // It reads which folders exist and writes nothing.
  const check = [
    `aws s3api list-objects-v2 --bucket prod --prefix ${releaseId}/ --max-keys 1 --query KeyCount --output text`,
    `aws s3api list-objects-v2 --bucket private-prod --prefix builds/${releaseId}/ --max-keys 1 --query KeyCount --output text`,
  ];
  assert.deepEqual(calls, [...check, searchCheck, derive(releaseId), ...check]);
});

test("named preview deploys reject reserved and oversized labels", () => {
  for (const previewName of ["prod", "a".repeat(64)]) {
    const result = deploy(["preview", "--skip-build"], { previewName });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid or reserved preview host label/);
    assert.deepEqual(result.calls, []);
  }
});

test("main is an ordinary named preview", () => {
  const result = deploy(["preview", "--skip-build"], { previewName: "main" });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(
    result.calls[2].startsWith("aws s3 sync dist/ s3://preview/main/ "),
  );
});

test("deploy refuses a missing environment or an unknown argument before any call", () => {
  for (const args of [[], ["--skip-build"], ["prod", "--force"]]) {
    const result = deploy(args);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Usage: deploy\.sh <environment>/);
    assert.deepEqual(result.calls, []);
  }
});

test("deploy stops before any call when an environment has no Terraform outputs", () => {
  const result = deploy(["staging", "--skip-build"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /S3_BUCKET_STAGING/);
  assert.deepEqual(result.calls, []);
});

test("successful builds bind the commit and data version to the site and its release record; failed builds cannot deploy", () => {
  const dir = mkdtempSync(join(resolve(tmpdir()), "build-release-"));
  try {
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "bin"));
    copyFileSync(
      new URL("build-release.mjs", import.meta.url),
      join(dir, "scripts/build-release.mjs"),
    );
    mkdirSync(join(dir, "src/lib"), { recursive: true });
    writeFileSync(
      join(dir, "src/lib/data-version.js"),
      "export const readDataVersion = async () => '000003';",
    );
    writeFileSync(
      join(dir, "bin/npm"),
      '#!/bin/sh\ntest "$1 $2" = "run build:site" && mkdir -p dist && echo "$RELEASE_ID" > dist/index.html && echo "$DATA_VERSION" > dist/version && exit "$BUILD_EXIT"\n',
      { mode: 0o755 },
    );
    copyFileSync(
      new URL("release-files.mjs", import.meta.url),
      join(dir, "scripts/release-files.mjs"),
    );
    copyFileSync(
      new URL("terraform-outputs.mjs", import.meta.url),
      join(dir, "scripts/terraform-outputs.mjs"),
    );
    writeFileSync(
      join(dir, "scripts/verify-refresh-unchanged.mjs"),
      "process.exit(Number(process.env.REFRESH_EXIT ?? 0));",
    );
    const commit = initializeRepository(dir);
    const build = (env = {}) =>
      spawnSync(process.execPath, ["scripts/build-release.mjs"], {
        cwd: dir,
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: join(dir, "bin") + ":" + process.env.PATH,
          BUILD_EXIT: "0",
          RELEASE_ID: "",
          RECAPTCHA_SITE_KEY: "fixture-site-key",
          ...env,
        },
      });
    assert.match(
      build({ RELEASE_ID: "prod-temp" }).stderr,
      /current commit hash/,
    );
    for (const staged of [false, true]) {
      writeFileSync(join(dir, "new-source.txt"), "uncommitted");
      if (staged)
        spawnSync("/usr/bin/git", ["-C", dir, "add", "new-source.txt"]);
      assert.match(build().stderr, /clean repository/);
      if (staged)
        spawnSync("/usr/bin/git", ["-C", dir, "reset", "--", "new-source.txt"]);
      rmSync(join(dir, "new-source.txt"));
    }
    const original = readFileSync(join(dir, "src/lib/data-version.js"), "utf8");
    writeFileSync(join(dir, "src/lib/data-version.js"), original + "\n");
    assert.match(build().stderr, /clean repository/);
    writeFileSync(join(dir, "src/lib/data-version.js"), original);
    assert.notEqual(build({ REFRESH_EXIT: "1" }).status, 0);
    assert.throws(() => readFileSync(join(dir, ".release/id")), {
      code: "ENOENT",
    });
    mkdirSync(join(dir, ".release"), { recursive: true });
    writeFileSync(join(dir, ".release/refreshed-at"), "stale\n");
    writeFileSync(join(dir, ".release/page-path.json"), "[]");
    assert.notEqual(build({ BUILD_EXIT: "1" }).status, 0);
    for (const stale of ["refreshed-at", "page-path.json"])
      assert.throws(() => readFileSync(join(dir, ".release", stale)), {
        code: "ENOENT",
      });
    const ids = new Set();
    for (const [pr, exit] of [
      ["", "0"],
      ["", "0"],
      ["42", "0"],
      ["42", "1"],
    ]) {
      const result = spawnSync(
        process.execPath,
        ["scripts/build-release.mjs"],
        {
          cwd: dir,
          env: {
            ...process.env,
            PATH: join(dir, "bin") + ":" + process.env.PATH,
            PR_NUMBER: pr,
            BUILD_EXIT: exit,
            DATA_VERSION: "stale",
            RECAPTCHA_SITE_KEY: "fixture-site-key",
          },
        },
      );
      if (exit !== "0") {
        assert.notEqual(result.status, 0);
        assert.throws(() => readFileSync(join(dir, ".release/id")), {
          code: "ENOENT",
        });
        continue;
      }
      assert.equal(result.status, 0, result.stderr.toString());
      const id = readFileSync(join(dir, ".release/id"), "utf8").trim();
      assert.equal(id, commit);
      assert.equal(
        readFileSync(join(dir, "dist/index.html"), "utf8").trim(),
        id,
      );
      for (const file of [
        ".release/source.json",
        ".release/build/release.json",
      ])
        assert.deepEqual(JSON.parse(readFileSync(join(dir, file), "utf8")), {
          commit,
          branch: "main",
          pr: pr || null,
          dataVersion: "000003",
        });
      assert.equal(
        readFileSync(join(dir, "dist/version"), "utf8").trim(),
        "000003",
      );
      // The router denies crawlers on non-production hosts; the build never does.
      assert.equal(existsSync(join(dir, "dist/robots.txt")), false);
      const check = () =>
        spawnSync(
          process.execPath,
          ["scripts/release-files.mjs", "--verify", id],
          { cwd: dir },
        );
      assert.equal(check().status, 0);
      writeFileSync(join(dir, "untracked.txt"), "dirty");
      assert.match(check().stderr.toString(), /clean repository/);
      rmSync(join(dir, "untracked.txt"));
      const wrongCommit = spawnSync(
        process.execPath,
        ["scripts/release-files.mjs", "--verify", "prod-temp"],
        { cwd: dir },
      );
      assert.match(wrongCommit.stderr.toString(), /current commit hash/);

      writeFileSync(join(dir, "dist/index.html"), "different build");
      assert.notEqual(check().status, 0);
      const productionCheck = spawnSync(
        process.execPath,
        ["scripts/release-files.mjs", "--verify", id, "prod"],
        { cwd: dir },
      );
      // Restore the modified page so this assertion checks source identity, not the inventory.
      writeFileSync(join(dir, "dist/index.html"), id + "\n");
      const sourceCheck = spawnSync(
        process.execPath,
        ["scripts/release-files.mjs", "--verify", id, "prod"],
        { cwd: dir },
      );
      assert.notEqual(productionCheck.status, 0);
      assert.equal(
        sourceCheck.status === 0,
        !pr,
        sourceCheck.stderr.toString(),
      );
      ids.add(id);
    }
    assert.equal(ids.size, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("closing a preview removes its folder and nothing else", () => {
  const dir = mkdtempSync(join(resolve(tmpdir()), "preview-cleanup-"));
  try {
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ type: "commonjs" }),
    );
    const log = join(dir, "aws.log");
    writeFileSync(
      join(dir, "aws"),
      `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.CALL_LOG, JSON.stringify(args) + '\\n');
`,
      { mode: 0o755 },
    );
    const env = {
      ...process.env,
      PATH: dir + ":" + process.env.PATH,
      CALL_LOG: log,
      PR_NUMBER: "12",
      S3_BUCKET_PREVIEW: "preview-site",
      CLOUDFRONT_DIST_PREVIEW: "preview-dist",
    };
    const run = spawnSync(
      process.execPath,
      [resolve("scripts/cleanup-preview.mjs")],
      { env },
    );
    assert.equal(run.status, 0, run.stderr.toString());
    const calls = readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      calls.filter((args) => args[1] === "rm").map((args) => args[2]),
      ["s3://preview-site/pr-12/"],
    );
    assert.equal(calls.length, 2);
    assert.deepEqual(calls.at(-1), [
      "cloudfront",
      "create-invalidation",
      "--distribution-id",
      "preview-dist",
      "--paths",
      "/*",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("promote.sh explains each guard failure on standard error", () => {
  const env = {
    ...process.env,
    S3_BUCKET: "fixture-site",
    RELEASE_DATA_BUCKET: "fixture-data",
    KVS_ARN: "fixture-kvs",
    CLOUDFRONT_DIST_ID: "fixture-dist",
  };
  for (const [args, message] of [
    [["fixture", "Bad Label"], /Expected namespace prod or a label/],
    [["fix\tture"], /Release ID must not contain control characters\./],
  ]) {
    const run = spawnSync("bash", [resolve("scripts/promote.sh"), ...args], {
      encoding: "utf8",
      env,
    });
    assert.equal(run.status, 1);
    assert.match(run.stderr, message);
  }
});

test("promote.sh replaces the bucket-root 404 page only for the production namespace", () => {
  for (const [namespace, copies] of [
    ["prod", true],
    ["pr-12", false],
  ]) {
    const dir = mkdtempSync(join(resolve(tmpdir()), "promote-404-"));
    try {
      mkdirSync(join(dir, "scripts"));
      mkdirSync(join(dir, "bin"));
      copyFileSync(
        new URL("promote.sh", import.meta.url),
        join(dir, "scripts/promote.sh"),
      );
      writeFileSync(
        join(dir, "bin/aws"),
        '#!/bin/sh\necho "$*" >> "$AWS_LOG"\necho etag\n',
        { mode: 0o755 },
      );
      const awsLog = join(dir, "calls");
      const run = spawnSync(
        "bash",
        [join(dir, "scripts/promote.sh"), "release-1", namespace],
        {
          cwd: dir,
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: `${join(dir, "bin")}:${process.env.PATH}`,
            AWS_LOG: awsLog,
            S3_BUCKET: "fixture-site",
            RELEASE_DATA_BUCKET: "fixture-data",
            KVS_ARN: "fixture-kvs",
            CLOUDFRONT_DIST_ID: "fixture-dist",
          },
        },
      );
      assert.equal(run.status, 0, run.stderr);
      const rootCopies = readFileSync(awsLog, "utf8")
        .split("\n")
        .filter((line) => line.includes("s3://fixture-site/404.html"));
      assert.equal(rootCopies.length, copies ? 1 : 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("promote.sh accepts the same preview labels as deploy.sh", () => {
  for (const [label, accepted] of [
    ["a", true],
    ["pr-12", true],
    ["-pr", false],
    ["pr-", false],
    ["a".repeat(64), false],
  ]) {
    const run = spawnSync(
      "bash",
      [resolve("scripts/promote.sh"), "fix\tture", label],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          S3_BUCKET: "s",
          RELEASE_DATA_BUCKET: "d",
          KVS_ARN: "k",
          CLOUDFRONT_DIST_ID: "c",
        },
      },
    );
    assert.equal(run.status, 1);
    // An accepted label proceeds to the next guard (the release ID).
    assert.equal(/Expected namespace/.test(run.stderr), !accepted, label);
  }
});

test("a production release build is given the Sentry token from Parameter Store, and no other build is", () => {
  const dir = mkdtempSync(join(resolve(tmpdir()), "build-release-sentry-"));
  try {
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "bin"));
    for (const file of [
      "build-release.mjs",
      "release-files.mjs",
      "terraform-outputs.mjs",
    ]) {
      copyFileSync(new URL(file, import.meta.url), join(dir, "scripts", file));
    }
    mkdirSync(join(dir, "src/lib"), { recursive: true });
    writeFileSync(
      join(dir, "src/lib/data-version.js"),
      "export const readDataVersion = async () => '000003';",
    );
    writeFileSync(
      join(dir, "bin/npm"),
      '#!/bin/sh\nmkdir -p dist && echo "$RELEASE_ID" > dist/index.html && printf "%s|%s|%s" "$SENTRY_AUTH_TOKEN" "$SENTRY_ORG" "$SENTRY_PROJECT" > "$BUILD_ENV_LOG"\n',
      { mode: 0o755 },
    );
    writeFileSync(
      join(dir, "bin/aws"),
      '#!/bin/sh\necho "aws $*" >> "$AWS_LOG"\nprintf "%s\\tstored-token\\n" "${PARAMETER_TYPE:-SecureString}"\n',
      { mode: 0o755 },
    );
    writeFileSync(
      join(dir, "scripts/verify-refresh-unchanged.mjs"),
      "process.exit(Number(process.env.REFRESH_EXIT ?? 0));",
    );
    initializeRepository(dir);
    const awsLog = join(dir, "calls");
    // Both logs sit under paths the fixture repository ignores.
    const buildEnvLog = join(dir, "bin", "build-env");
    const run = (extra) => {
      writeFileSync(awsLog, "");
      return spawnSync(process.execPath, ["scripts/build-release.mjs"], {
        cwd: dir,
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: join(dir, "bin") + ":" + process.env.PATH,
          RELEASE_ID: "",
          RECAPTCHA_SITE_KEY: "fixture-site-key",
          SENTRY_ORG: "fixture-org",
          SENTRY_PROJECT: "fixture-project",
          SENTRY_AUTH_TOKEN: "",
          AWS_LOG: awsLog,
          BUILD_ENV_LOG: buildEnvLog,
          ...extra,
        },
      });
    };
    const build = (extra) => {
      const result = run(extra);
      assert.equal(result.status, 0, result.stderr);
      return {
        buildEnv: readFileSync(buildEnvLog, "utf8"),
        aws: readFileSync(awsLog, "utf8"),
      };
    };

    const ordinary = build({});
    assert.equal(ordinary.buildEnv, "|fixture-org|fixture-project");
    assert.equal(ordinary.aws, "");

    rmSync(join(dir, "dist"), { recursive: true, force: true });
    const production = build({ SENTRY_SOURCEMAPS: "upload" });
    assert.equal(
      production.buildEnv,
      "stored-token|fixture-org|fixture-project",
    );
    assert.match(
      production.aws,
      /^aws ssm get-parameter .*--name \/policeconduct\.org\/default\/secrets\/SENTRY_AUTH_TOKEN --with-decryption/,
    );

    rmSync(join(dir, "dist"), { recursive: true, force: true });
    rmSync(buildEnvLog);
    const plain = run({
      SENTRY_SOURCEMAPS: "upload",
      PARAMETER_TYPE: "String",
    });
    assert.notEqual(plain.status, 0);
    assert.match(
      plain.stderr,
      /SENTRY_AUTH_TOKEN in Parameter Store must be a SecureString, but its type is 'String'/,
    );
    assert.equal(existsSync(buildEnvLog), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
