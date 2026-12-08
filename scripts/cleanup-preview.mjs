import { execFileSync } from "node:child_process";

const {
  PR_NUMBER,
  S3_BUCKET_PREVIEW,
  KVS_ARN_PREVIEW,
  CLOUDFRONT_DIST_PREVIEW,
} = process.env;
if (
  !/^[1-9]\d*$/.test(PR_NUMBER ?? "") ||
  !S3_BUCKET_PREVIEW ||
  !KVS_ARN_PREVIEW ||
  !CLOUDFRONT_DIST_PREVIEW
)
  throw new Error("Missing preview configuration or invalid PR number");

const aws = (args) => execFileSync("aws", args, { encoding: "utf8" });
const readJson = (args) => JSON.parse(aws([...args, "--output", "json"]));
const folder = "pr-" + PR_NUMBER;
const prefixes = ["r:" + folder + ":/", "o:" + folder + ":/"];
const keys = [];
let token;
do {
  const page = readJson([
    "cloudfront-keyvaluestore",
    "list-keys",
    "--kvs-arn",
    KVS_ARN_PREVIEW,
    "--no-paginate",
    ...(token ? ["--next-token", token] : []),
  ]);
  for (const { Key } of page.Items ?? []) {
    if (prefixes.some((prefix) => Key.startsWith(prefix))) keys.push({ Key });
  }
  token = page.NextToken;
} while (token);
for (let offset = 0; offset < keys.length; offset += 50) {
  const { ETag } = readJson([
    "cloudfront-keyvaluestore",
    "describe-key-value-store",
    "--kvs-arn",
    KVS_ARN_PREVIEW,
  ]);
  aws([
    "cloudfront-keyvaluestore",
    "update-keys",
    "--cli-input-json",
    JSON.stringify({
      KvsARN: KVS_ARN_PREVIEW,
      IfMatch: ETag,
      Deletes: keys.slice(offset, offset + 50),
    }),
  ]);
}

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
