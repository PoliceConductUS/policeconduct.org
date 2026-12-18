// The redirect build. Compares the www sitemap with the local build of a target,
// derives the full set of redirects and writes each one at its old path in the
// folder that holds the target's pages. See "Redirect build" in
// openspec/changes/atomic-sha-deploys/design.md.
//
// Usage: build-redirects.mjs [<commit>] [--derive | --write]
//        build-redirects.mjs --preview <label> [--derive | --write]
//
// --derive derives, checks and saves the set in .release/redirect-build/.
// --write  writes the saved set. With neither, the command does both.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { identityKey, pageIdentities } from "../src/lib/page-identity.js";
import { listedPaths, pageIdentityOf } from "./page-records.mjs";
import { pacedFetch } from "./paced-fetch.mjs";
import {
  assertRedirectPath,
  redirectObjectKey,
  withTrailingSlash,
} from "./redirect-object-key.mjs";
import {
  checkRedirects,
  NO_TARGET_REASONS,
} from "./verify-redirect-coverage.mjs";

const LIST_KEY = "_redirect-map.json";
const NUMBERED = /^(.*\/)page\/[1-9]\d*\/$/;
const BELOW_PAGE = /^(.*\/)(?:page\/\d+|watch\/[^/]+)\/$/;
const OLD_VIDEO = /^\/videos?\/|\/watch\/[^/]+\/$/;

/** Reads the site a release replaces. */
export function wwwReader(origin, pace) {
  const request = pacedFetch(origin, pace);
  const get = async (pathname) => (await request(pathname, [200])).body;
  const locations = (xml) =>
    [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(
      ([, location]) => new URL(location).pathname,
    );
  return {
    async page(pathname) {
      const { status, body } = await request(pathname, [200, 404]);
      return status === 200 ? body : null;
    },
    async sitemapPaths() {
      const paths = [];
      for (const child of locations(await get("/sitemap-index.xml")))
        paths.push(...locations(await get(child)));
      if (paths.length === 0) throw new Error("The www sitemap lists no page");
      return paths;
    },
    async redirects() {
      const { redirects } = JSON.parse(await get(`/${LIST_KEY}`));
      if (!Array.isArray(redirects) || redirects.length === 0)
        throw new Error(`www's ${LIST_KEY} lists no redirect`);
      return redirects;
    },
  };
}

/** The local build in `root`. */
export function localTarget(root) {
  const dist = path.join(root, "dist");
  const rows = JSON.parse(
    readFileSync(path.join(root, ".release/page-path.json"), "utf8"),
  );
  // Names, not existsSync: S3 keys are case-sensitive and a Mac disk is not.
  const pages = new Set(
    readdirSync(dist, { recursive: true }).filter((name) =>
      name.endsWith(".html"),
    ),
  );
  return {
    root,
    rows,
    isPage: (pathname) => pages.has(redirectObjectKey(pathname)),
    html: (pathname) =>
      readFileSync(path.join(dist, redirectObjectKey(pathname)), "utf8"),
  };
}

/** Paths that may return 404 (route-absences.json). */
export function readExclusions(text) {
  const entries = JSON.parse(text);
  if (
    !Array.isArray(entries) ||
    !entries.every(
      ({ path: pathname, reason }) =>
        typeof pathname === "string" &&
        /^\/(?:[^/\s*?#]+\/)*$/.test(pathname) &&
        typeof reason === "string" &&
        reason.trim(),
    )
  )
    throw new Error(
      "Each route-absences.json entry needs an exact /path/ and a nonempty reason.",
    );
  return new Set(entries.map((entry) => entry.path));
}

/**
 * Derives the full redirect set.
 * @returns the set, and every www path that gets no redirect with its reason
 */
export async function deriveRedirects({ www, target, exclusions }) {
  const { isPage, rows } = target;
  const sitemapPaths = [...new Set(await www.sitemapPaths())];
  const served = await www.redirects();

  const carried = new Map();
  for (const { from, to } of served) {
    if (from.endsWith("*")) continue;
    const old = withTrailingSlash(from);
    const other = carried.get(old);
    if (other !== undefined && other !== to)
      throw new Error(`${old} has two targets on www: ${other} and ${to}`);
    carried.set(old, to);
  }

  const statusByPath = new Map(rows.map((row) => [row.path, row.status]));
  const pathByIdentity = new Map(
    [...pageIdentities(rows)].map(([pathname, identity]) => [
      identityKey(identity),
      pathname,
    ]),
  );
  const agedOut = (pathname) =>
    statusByPath.get(pathname) === "aged_out" ||
    statusByPath.get(pathname.match(BELOW_PAGE)?.[1]) === "aged_out";
  // Each result is { to }, { reason } or { unidentified: <a page without an
  // identifier that it depends on> }.
  const resolved = new Map();
  const resolve = async (pathname) => {
    if (isPage(pathname)) return { to: pathname };
    if (!resolved.has(pathname))
      resolved.set(pathname, await resolveMissing(pathname));
    return resolved.get(pathname);
  };
  const resolveMissing = async (pathname) => {
    if (exclusions.has(pathname)) return { reason: "excluded" };
    if (agedOut(pathname)) return { reason: "agedOut" };
    if (OLD_VIDEO.test(pathname)) return { reason: "oldVideo" };
    const html = await www.page(pathname);
    const numbered = pathname.match(NUMBERED);
    if (numbered) {
      if (html === null) return { reason: "missingOnWww" };
      const [first] = listedPaths(html);
      const list = first && (await resolve(numbered[1]));
      const entry = first && (await resolve(first));
      const unknown = list?.unidentified ?? entry?.unidentified;
      if (unknown) return { unidentified: unknown };
      const page = entry?.to && list?.to && listPageWith(list.to, entry.to);
      return page ? { to: page } : { reason: "numberedList" };
    }
    if (html === null) return { reason: "missingOnWww" };
    const identity = pageIdentityOf(html);
    if (identity) {
      const current = pathByIdentity.get(identityKey(identity));
      if (current === undefined) return { reason: "recordGone" };
      if (agedOut(current)) return { reason: "agedOut" };
      return { to: current };
    }
    // Every page on www carries its identifier, so this page needs an entry in
    // route-absences.json or a redirect.
    return { unidentified: pathname };
  };
  const listPageWith = (list, entry) => {
    for (let number = 1; ; number += 1) {
      const pathname = number === 1 ? list : `${list}page/${number}/`;
      if (!isPage(pathname)) return null;
      if (listedPaths(target.html(pathname)).includes(entry)) return pathname;
    }
  };

  const missing = sitemapPaths.filter((pathname) => !isPage(pathname));
  // A carried redirect goes unless its old path is still missing on purpose.
  const kept = [...carried].filter(
    ([from]) => !exclusions.has(from) && !isPage(from),
  );
  const needed = [...missing, ...kept.map(([, to]) => to)];
  for (const pathname of needed) await resolve(pathname);
  const redirects = new Map();
  const noTarget = new Map();
  for (const pathname of missing) {
    const { to, reason } = resolved.get(pathname);
    if (to) redirects.set(pathname, to);
    else if (reason) noTarget.set(pathname, reason);
  }
  const added = redirects.size;
  const repointed = [];
  const dropped = [...carried]
    .filter(([from]) => exclusions.has(from) || isPage(from))
    .map(([from, to]) => ({
      from,
      to,
      reason: isPage(from) ? "page" : "excluded",
    }));
  const unresolved = [];
  for (const [from, to] of kept) {
    if (redirects.has(from)) continue;
    const result = await resolve(to);
    if (result.unidentified)
      unresolved.push(
        `redirect ${from} -> ${to}: ${result.unidentified} has no page identifier`,
      );
    else if (result.reason) dropped.push({ from, to, reason: result.reason });
    else {
      redirects.set(from, result.to);
      if (result.to !== to) repointed.push({ from, to: result.to, was: to });
    }
  }

  for (const [from, to] of redirects) {
    assertRedirectPath(from);
    assertRedirectPath(to);
  }
  const failures = [
    ...unresolved,
    ...checkRedirects({
      sitemapPaths,
      redirects,
      noTarget,
      exclusions,
      isPage,
      statusByPath,
    }),
  ];
  return {
    redirects: new Map([...redirects].sort(([a], [b]) => (a < b ? -1 : 1))),
    noTarget,
    added,
    repointed,
    dropped,
    failures,
  };
}

/** Runs `task` for each item, `limit` at a time, and stops at the first error. */
async function forEachOf(items, limit, task) {
  const queue = [...items];
  let failed = false;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (queue.length && !failed) {
        try {
          await task(queue.shift());
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }),
  );
}

/**
 * Writes the set to `<folder>/`: a file at every old path, then the list. The
 * folder also holds the pages, so a file goes only when the folder's earlier
 * list names it and the set does not.
 * @param bucket { put(key, options), read(key), remove(keys) }
 */
export async function writeRedirects({ bucket, folder, redirects, now }) {
  const prefix = `${folder}/`;
  const keyOf = (from) => prefix + redirectObjectKey(from);
  const keys = new Set([...redirects.keys()].map(keyOf));
  const earlier = await bucket.read(prefix + LIST_KEY);
  const stale = earlier
    ? JSON.parse(earlier)
        .redirects.map(({ from }) => keyOf(from))
        .filter((key) => !keys.has(key))
    : [];
  await forEachOf(redirects, 64, async ([from, to]) => {
    await bucket.put(keyOf(from), {
      ContentType: "text/html; charset=utf-8",
      Metadata: { "redirect-location": to },
      Body: "",
      ContentLength: 0,
    });
  });
  for (let start = 0; start < stale.length; start += 1000)
    await bucket.remove(stale.slice(start, start + 1000));
  await bucket.put(`${prefix}${LIST_KEY}`, {
    ContentType: "application/json",
    Body: JSON.stringify({
      generatedAt: now.toISOString(),
      redirects: [...redirects].map(([from, to]) => ({
        from,
        to,
        status: 301,
      })),
    }),
  });
  return { written: redirects.size, deleted: stale.length };
}

async function s3Bucket(name) {
  const {
    DeleteObjectsCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    S3Client,
  } = await import("@aws-sdk/client-s3");
  const client = new S3Client({ region: "us-east-1", maxAttempts: 10 });
  return {
    put: (Key, options) =>
      client.send(
        new PutObjectCommand({
          Bucket: name,
          Key,
          CacheControl: "no-cache",
          ...options,
        }),
      ),
    /** The text of a file, or null when there is none. */
    async read(Key) {
      try {
        const { Body } = await client.send(
          new GetObjectCommand({ Bucket: name, Key }),
        );
        return await Body.transformToString();
      } catch (error) {
        if (error.name === "NoSuchKey") return null;
        throw error;
      }
    },
    /** Whether the file exists. */
    async exists(Key) {
      try {
        await client.send(new HeadObjectCommand({ Bucket: name, Key }));
        return true;
      } catch (error) {
        if (error.name === "NotFound") return false;
        throw error;
      }
    },
    /** The commit scripts/upload-release.sh recorded on a file. */
    async commitOf(Key) {
      try {
        const { Metadata } = await client.send(
          new HeadObjectCommand({ Bucket: name, Key }),
        );
        return Metadata["build-commit"];
      } catch (error) {
        if (error.name === "NotFound") return undefined;
        throw error;
      }
    },
    async remove(keys) {
      const { Errors = [] } = await client.send(
        new DeleteObjectsCommand({
          Bucket: name,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      if (Errors.length)
        throw new Error(`Could not delete ${Errors[0].Key}: ${Errors[0].Code}`);
    },
  };
}

/** Derives and checks the set, prints it and returns what --write needs. */
async function derive(target, { www, log }) {
  const { redirects, noTarget, added, repointed, dropped, failures } =
    await deriveRedirects({
      www,
      target,
      exclusions: readExclusions(
        readFileSync(path.join(target.root, "route-absences.json"), "utf8"),
      ),
    });
  log(
    `${redirects.size} redirects: ${redirects.size - added} carried (${repointed.length} with a new target), ${added} added. ${dropped.length} dropped.`,
  );
  for (const [reason, text] of Object.entries(NO_TARGET_REASONS)) {
    const paths = [...noTarget].filter(([, value]) => value === reason);
    if (paths.length) log(`${paths.length} without a page: ${text}`);
    if (reason === "recordGone")
      for (const [pathname] of paths) log(`- ${pathname}`);
  }
  for (const { from, to, reason } of dropped)
    log(`dropped ${from} -> ${to}: ${NO_TARGET_REASONS[reason] ?? reason}`);
  if (failures.length) {
    for (const failure of failures) log(`- ${failure}`);
    throw new Error(`The redirect check failed (${failures.length}).`);
  }
  return {
    added,
    redirects: Object.fromEntries(redirects),
    noTarget: Object.fromEntries(noTarget),
    repointed,
    dropped,
  };
}

/**
 * The command. `services` holds everything it reaches outside its folder; see
 * the call at the end of this file.
 */
export async function run(args, services) {
  const { root, log } = services;
  const flags = new Set(args.filter((arg) => arg.startsWith("--")));
  const [argument, ...extra] = args.filter((arg) => !arg.startsWith("--"));
  const preview = flags.delete("--preview");
  const deriveOnly = flags.delete("--derive");
  const writeOnly = flags.delete("--write");
  if (
    extra.length ||
    flags.size ||
    (preview && !argument) ||
    (deriveOnly && writeOnly)
  )
    throw new Error(
      "Usage: build-redirects.mjs [<commit> | --preview <label>] [--derive | --write]",
    );
  if (preview && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(argument))
    throw new Error(`Invalid preview label: ${argument}`);

  const commit = services.commit(
    preview ? "HEAD" : (argument ?? "origin/main"),
  );
  const folder = preview ? argument : commit;
  const saved = path.join(root, `.release/redirect-build/${folder}.json`);
  const { commit: built } = JSON.parse(
    readFileSync(path.join(root, ".release/source.json"), "utf8"),
  );
  if (built !== commit)
    throw new Error(
      `The local build is ${built}, not ${commit}. Run npm run build first.`,
    );
  services.verifyBuild(commit, preview ? folder : "prod");

  if (!writeOnly) {
    const set = await derive(localTarget(root), { www: services.www, log });
    await mkdir(path.dirname(saved), { recursive: true });
    await writeFile(saved, JSON.stringify({ commit, ...set }, null, 2));
  }
  if (deriveOnly) return;

  const set = JSON.parse(readFileSync(saved, "utf8"));
  if (set.commit !== commit)
    throw new Error(`${saved} is for ${set.commit}, not ${commit}.`);
  const { bucket, invalidate, released } = await services.site(
    preview ? "preview" : "prod",
  );
  // A production folder is written once, by the deploy that creates it, before
  // the deploy marks the release complete. A complete release is never written.
  if (!preview && (await released(commit)))
    throw new Error(
      `Release ${commit} is complete. A production release folder is never written again: deploy a new commit.`,
    );
  // The daily job never replaces the 404 page, so it keeps the upload's commit.
  const uploaded = await bucket.commitOf(`${folder}/404.html`);
  if (uploaded !== commit)
    throw new Error(
      `${folder}/ holds the build of ${uploaded ?? "no commit"}, not ${commit}. Deploy it first.`,
    );
  const { written, deleted } = await writeRedirects({
    bucket,
    folder,
    redirects: new Map(Object.entries(set.redirects)),
    now: new Date(),
  });
  invalidate();
  log(`Wrote ${written} and deleted ${deleted} redirects in ${folder}/.`);
}

/** The site bucket and distribution of an environment, from Terraform. */
async function terraformSite(environment) {
  const names =
    environment === "preview"
      ? ["S3_BUCKET_PREVIEW", "CLOUDFRONT_DIST_PREVIEW"]
      : ["S3_BUCKET", "CLOUDFRONT_DIST_ID", "RELEASE_DATA_BUCKET"];
  const { resolveTerraformEnv } = await import("./terraform-outputs.mjs");
  const resolved = resolveTerraformEnv(names);
  const [bucketName, distribution, dataBucketName] = names.map(
    (name) => resolved[name],
  );
  const dataBucket = dataBucketName && (await s3Bucket(dataBucketName));
  return {
    bucket: await s3Bucket(bucketName),
    /** Whether the production release's completion marker is uploaded. */
    released: (commit) =>
      dataBucket.exists(`builds/${commit}/build/release.json`),
    invalidate: () =>
      execFileSync("aws", [
        "cloudfront",
        "create-invalidation",
        "--distribution-id",
        distribution,
        "--paths",
        "/*",
      ]),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const origin = "https://www.policeconduct.org/";
  run(process.argv.slice(2), {
    root: process.cwd(),
    log: console.log,
    www: wwwReader(origin),
    commit: (name) =>
      execFileSync("git", ["rev-parse", name], { encoding: "utf8" }).trim(),
    verifyBuild: (commit, namespace) =>
      execFileSync(
        process.execPath,
        ["scripts/release-files.mjs", "--verify", commit, namespace],
        { stdio: "inherit" },
      ),
    site: terraformSite,
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
