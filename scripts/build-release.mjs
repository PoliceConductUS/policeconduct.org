import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { readDataVersion } from "../src/lib/data-version.js";
import { resolveTerraformEnv } from "./terraform-outputs.mjs";

// Machine settings come from the optional local .env; the site key comes from
// Terraform outputs unless the caller (CI) already set it.
if (existsSync(".env")) process.loadEnvFile(".env");
resolveTerraformEnv(["RECAPTCHA_SITE_KEY"]);

// scripts/deploy.sh asks for this on a production release. The auth
// token is a secret, so it comes from Parameter Store and nowhere else.
if (process.env.SENTRY_SOURCEMAPS === "upload") {
  resolveTerraformEnv(["SENTRY_ORG", "SENTRY_PROJECT"]);
  // Text output is the type, a tab, then the value.
  const [type, token] = execFileSync(
    "aws",
    [
      "ssm",
      "get-parameter",
      "--region",
      "us-east-1",
      "--name",
      "/policeconduct.org/default/secrets/SENTRY_AUTH_TOKEN",
      "--with-decryption",
      "--query",
      "Parameter.[Type,Value]",
      "--output",
      "text",
    ],
    { encoding: "utf8" },
  )
    .trim()
    .split("\t");
  if (type !== "SecureString")
    throw new Error(
      `SENTRY_AUTH_TOKEN in Parameter Store must be a SecureString, but its type is '${type}'`,
    );
  if (!token) throw new Error("SENTRY_AUTH_TOKEN in Parameter Store is empty");
  process.env.SENTRY_AUTH_TOKEN = token;
}

const pr = process.env.PR_NUMBER;
if (pr && !/^[1-9]\d*$/.test(pr)) throw new Error("Invalid PR_NUMBER");
const commit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const branch = execFileSync("git", ["branch", "--show-current"], {
  encoding: "utf8",
}).trim();
const releaseId = commit;
if (process.env.RELEASE_ID && process.env.RELEASE_ID !== commit)
  throw new Error("Deployment folder must equal the current commit hash");
if (
  execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], {
    encoding: "utf8",
  }).trim()
)
  throw new Error("Deployment requires a clean repository");
// Read from the database every time: a value in the environment may be stale.
const dataVersion = await readDataVersion();
const options = {
  stdio: "inherit",
  env: { ...process.env, RELEASE_ID: releaseId, DATA_VERSION: dataVersion },
};

rmSync(".release/id", { force: true });
rmSync(".release/build", { recursive: true, force: true });
rmSync(".release/refreshed-at", { force: true });
rmSync(".release/page-path.json", { force: true });
mkdirSync(".release/build", { recursive: true });
const source = JSON.stringify({ commit, branch, pr: pr || null, dataVersion });
writeFileSync(".release/source.json", source);
writeFileSync(".release/build/release.json", source);
execFileSync("npm", ["run", "build:site"], options);
execFileSync(
  process.execPath,
  ["scripts/verify-refresh-unchanged.mjs"],
  options,
);
execFileSync(
  process.execPath,
  ["scripts/release-files.mjs", "--record", releaseId],
  options,
);
writeFileSync(".release/id", releaseId + "\n");
console.log("Built release " + releaseId);
