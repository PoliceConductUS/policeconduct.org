import { execFileSync } from "node:child_process";

const { PR_NUMBER, S3_BUCKET_PREVIEW, CLOUDFRONT_DIST_PREVIEW } = process.env;
if (
  !/^[1-9]\d*$/.test(PR_NUMBER ?? "") ||
  !S3_BUCKET_PREVIEW ||
  !CLOUDFRONT_DIST_PREVIEW
)
  throw new Error("Missing preview configuration or invalid PR number");

const aws = (args) => execFileSync("aws", args, { encoding: "utf8" });
const folder = "pr-" + PR_NUMBER;

// Private commit artifacts may still be used by other previews.
aws([
  "s3",
  "rm",
  `s3://${S3_BUCKET_PREVIEW}/${folder}/`,
  "--recursive",
  "--only-show-errors",
]);
aws([
  "cloudfront",
  "create-invalidation",
  "--distribution-id",
  CLOUDFRONT_DIST_PREVIEW,
  "--paths",
  "/*",
]);
