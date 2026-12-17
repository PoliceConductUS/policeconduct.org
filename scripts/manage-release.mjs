import { execFileSync } from "node:child_process";
import { resolveTerraformEnv } from "./terraform-outputs.mjs";

const [operation, folder] = process.argv.slice(2);
if (
  operation !== "promote" ||
  !folder ||
  folder === "." ||
  folder === ".." ||
  /[\\/]/.test(folder) ||
  Array.from(folder).some(
    (character) =>
      character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  )
)
  throw new Error("Expected promote and one folder name");
resolveTerraformEnv([
  "S3_BUCKET",
  "RELEASE_DATA_BUCKET",
  "KVS_ARN",
  // scripts/promote.sh also invalidates the CloudFront distribution.
  "CLOUDFRONT_DIST_ID",
]);
execFileSync("bash", ["scripts/promote.sh", folder], { stdio: "inherit" });
