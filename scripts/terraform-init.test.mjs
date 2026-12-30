import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

// The script runs from a copy inside a temp repository, so the `.env` it reads
// is the fixture's. Fake `aws` and `terraform` log their profile and arguments.
function run(t, { args = ["stack"], env = {}, dotenv } = {}) {
  const dir = mkdtempSync(join(resolve(tmpdir()), "terraform-init-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  mkdirSync(join(dir, "scripts"));
  const script = join(dir, "scripts", "terraform-init.sh");
  cpSync("scripts/terraform-init.sh", script);
  if (dotenv !== undefined) writeFileSync(join(dir, ".env"), dotenv);
  writeFileSync(
    join(bin, "aws"),
    `#!/usr/bin/env bash
printf 'profile=%s args=%s\\n' "\${AWS_PROFILE-}" "$*" >> "$AWS_LOG"
printf '%s' "$CALLER"
exit "$IDENTITY_EXIT"
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(bin, "terraform"),
    `#!/usr/bin/env bash
printf '%s\\n' "$@" >> "$TERRAFORM_LOG"
exit "$INIT_EXIT"
`,
    { mode: 0o755 },
  );
  const awsLog = join(dir, "aws-calls");
  const terraformLog = join(dir, "terraform-calls");
  const baseEnv = { ...process.env };
  delete baseEnv.AWS_PROFILE;
  const result = spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    env: {
      ...baseEnv,
      BASH_ENV: "/dev/null",
      PATH: `${bin}:${process.env.PATH}`,
      AWS_LOG: awsLog,
      TERRAFORM_LOG: terraformLog,
      CALLER: "123456789012",
      IDENTITY_EXIT: "0",
      INIT_EXIT: "0",
      ...env,
    },
  });
  const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
  return { ...result, aws: read(awsLog), terraform: read(terraformLog) };
}

test("init names the state bucket from the signed-in account", (t) => {
  const result = run(t, { env: { AWS_PROFILE: "from-shell" } });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.aws,
    "profile=from-shell args=sts get-caller-identity --query Account --output text\n",
  );
  assert.deepEqual(result.terraform.trimEnd().split("\n"), [
    "-chdir=stack",
    "init",
    "-input=false",
    "-backend-config=bucket=policeconduct-tfstate-123456789012",
  ]);
});

test("extra arguments reach terraform init unchanged", (t) => {
  const result = run(t, {
    args: ["stack", "-reconfigure", "-upgrade"],
    env: { AWS_PROFILE: "from-shell" },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.terraform.trimEnd().split("\n").slice(3), [
    "-backend-config=bucket=policeconduct-tfstate-123456789012",
    "-reconfigure",
    "-upgrade",
  ]);
});

test("AWS_PROFILE comes from .env only when the shell has not set one", (t) => {
  const dotenv = 'OTHER=1\nAWS_PROFILE="from-dotenv"\nSECRET=never-read\n';
  const unset = run(t, { dotenv });
  assert.equal(unset.status, 0, unset.stderr);
  assert.match(unset.aws, /^profile=from-dotenv /);
  const set = run(t, { dotenv, env: { AWS_PROFILE: "from-shell" } });
  assert.equal(set.status, 0, set.stderr);
  assert.match(set.aws, /^profile=from-shell /);
});

for (const caller of ["", "None", "12345678901", "1234567890123"]) {
  test(`init is refused when the caller account is ${JSON.stringify(caller)}`, (t) => {
    const result = run(t, { env: { CALLER: caller } });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /AWS caller account is missing or invalid/);
    assert.equal(result.terraform, "");
  });
}

test("a failed identity read stops before terraform with its exit status", (t) => {
  const result = run(t, { env: { IDENTITY_EXIT: "23" } });
  assert.equal(result.status, 23);
  assert.equal(result.terraform, "");
});

test("a failed terraform init keeps its exit status", (t) => {
  const result = run(t, { env: { INIT_EXIT: "7" } });
  assert.equal(result.status, 7);
});

test("the stack directory is required", (t) => {
  const result = run(t, { args: [] });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Usage: terraform-init\.sh STACK_DIR/);
  assert.equal(result.aws, "");
});
