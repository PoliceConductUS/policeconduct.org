import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  copyFile,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const DEPLOY_SCRIPT =
  "infrastructure/bootstrap-policeconduct/scripts/deploy-forms-api.sh";
// Placeholder accounts: the caller must be in the account that owns the topic.
const ACCOUNT = "123456789012";
const OTHER_ACCOUNT = "000000000000";
const TOPIC_ARN = `arn:aws:sns:us-east-1:${ACCOUNT}:fixture`;
const OTHER_TOPIC_ARN = `arn:aws:sns:us-east-1:${ACCOUNT}:other`;

for (const scenario of [
  "match",
  "account-mismatch",
  "mismatch",
  "read-failure",
  "unknown",
  "install-failure",
  "origin-missing-preview",
  "origin-missing-prod",
  "origin-wrong-preview",
  "origin-wrong-prod",
]) {
  test(`forms release configuration ownership: ${scenario}`, async () => {
    const dir = await mkdtemp(join(resolve(tmpdir()), "forms-release-"));
    try {
      const bin = join(dir, "bin");
      const scripts = join(dir, "scripts");
      const source = join(dir, "lambdas/forms-api");
      await Promise.all([
        mkdir(bin),
        mkdir(scripts),
        mkdir(source, { recursive: true }),
      ]);
      await copyFile(DEPLOY_SCRIPT, join(scripts, "deploy.sh"));
      await writeFile(
        join(source, "index.mjs"),
        "export const handler = () => {};\n",
      );
      const log = join(dir, "calls");
      const envLog = join(dir, "environment");
      await writeFile(
        join(bin, "aws"),
        `#!/bin/bash
printf '%s\n' "$*" >> "$CALL_LOG"
case "$1 $2" in
  'sts get-caller-identity') echo "$CALLER" ;;
  'sns get-topic-attributes') echo '{}' ;;
  'sns list-subscriptions-by-topic') echo '{"Subscriptions":[{"SubscriptionArn":"arn:fixture"}]}' ;;
  'lambda get-function-configuration')
    if [[ "$*" == *"--query Environment --output json"* ]]; then echo '{"Variables":{"KEPT":"secret-value"}}'; exit; fi
    [[ "$SCENARIO" != read-failure ]] || exit 1
    label=""; origin='"production"'; fn=prod
    if [[ "$*" == *preview* ]]; then label=preview; origin='"preview"'; fn=preview; fi
    topic=${TOPIC_ARN}
    if [[ "$SCENARIO" == mismatch && "$fn" == prod ]]; then topic=${OTHER_TOPIC_ARN}; fi
    if [[ "$SCENARIO" == "origin-missing-$fn" ]]; then origin=null; fi
    if [[ "$SCENARIO" == "origin-wrong-$fn" && "$fn" == prod ]]; then origin='"preview"'; fi
    if [[ "$SCENARIO" == "origin-wrong-$fn" && "$fn" == preview ]]; then origin='"production"'; fi
    printf '{"topic":"%s","label":"%s","origin":%s}\n' "$topic" "$label" "$origin" ;;
  'lambda publish-version') echo 1 ;;
  'lambda update-function-configuration')
    for arg in "$@"; do [[ "$arg" != file://* ]] || cat "\${arg#file://}" >> "$ENV_LOG"; done ;;
  'lambda update-function-code'|'lambda wait') echo ok ;;
  *) exit 99 ;;
esac
`,
        { mode: 0o755 },
      );
      await writeFile(
        join(bin, "npm"),
        `#!/bin/bash
printf 'npm %s\\n' "$*" >> "$CALL_LOG"
[[ "$1" == ci ]] || exit 98
[[ "$SCENARIO" != install-failure ]] || exit 1
`,
        {
          mode: 0o755,
        },
      );
      await writeFile(join(bin, "git"), `#!/bin/bash\necho ${COMMIT}\n`, {
        mode: 0o755,
      });
      await writeFile(join(bin, "zip"), '#!/bin/bash\ntouch "$4"\n', {
        mode: 0o755,
      });
      const args = [
        join(scripts, "deploy.sh"),
        "--apply",
        "--topic-arn",
        TOPIC_ARN,
      ];
      if (scenario === "unknown") args.push("--only", "unmanaged-function");
      const result = spawnSync("bash", args, {
        encoding: "utf8",
        env: {
          ...process.env,
          BASH_ENV: "/dev/null",
          PATH: `${bin}:${process.env.PATH}`,
          CALL_LOG: log,
          ENV_LOG: envLog,
          SCENARIO: scenario,
          CALLER: scenario === "account-mismatch" ? OTHER_ACCOUNT : ACCOUNT,
        },
      });
      const calls = await readFile(log, "utf8").catch(() => {
        throw new Error(result.stderr + result.stdout);
      });
      if (scenario === "match") {
        assert.equal(result.status, 0, result.stderr);
        const environment = JSON.stringify(
          { Variables: { KEPT: "secret-value", FORMS_API_VERSION: COMMIT } },
          null,
          2,
        );
        assert.equal(
          await readFile(envLog, "utf8"),
          (environment + "\n").repeat(2),
        );
        assert.doesNotMatch(result.stdout + result.stderr, /secret-value/);
        assert.equal(
          (calls.match(/lambda update-function-code/g) || []).length,
          2,
        );
      } else {
        assert.notEqual(result.status, 0);
        assert.doesNotMatch(calls, /publish-version|update-function-/);
      }
      if (scenario === "account-mismatch") {
        assert.match(
          result.stderr,
          new RegExp(
            `wrong AWS account: --topic-arn '${TOPIC_ARN}' is not an SNS ARN in the signed-in account ${OTHER_ACCOUNT}`,
          ),
        );
        assert.doesNotMatch(calls, /sns|lambda/);
      }
      if (scenario.startsWith("origin-")) {
        const fn = scenario.endsWith("-prod")
          ? "policeconduct-forms-api-prod"
          : "policeconduct-forms-api-preview";
        assert.match(
          result.stderr,
          new RegExp(
            `FORMS_ORIGIN_ENVIRONMENT differs for ${fn}; apply bootstrap Terraform before deploying code`,
          ),
        );
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}
