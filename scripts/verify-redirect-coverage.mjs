// Build-time guard: account for every prior URL across a deploy.
//
// Invariant — every URL in the PRIOR sitemap must, in THIS build, be either:
//   (a) a static route in the new sitemap, or
//   (b) redirect to a static route that is NOT itself a redirect source
//       (single hop => no chains, no cycles, no redirect-to-404), or
//   (c) explicitly listed in route-absences.json with a reason (normal 404).
//       Absence does not mean permanent removal or promise a return date, or
//   (d) a page whose own row in .release/page-path.json is "aged_out" (intake
//       stopped publishing it). A page/<N>/ or watch/<segment>/ URL passes when
//       its page URL (that suffix removed) is "aged_out" there; a page/<N>/ URL
//       also passes when its page URL is a route in this build.
//
// .release/page-path.json is a JSON array of { path, status } entries with
// status "published" or "aged_out". A missing or malformed file fails.
//
// Prior sitemap source (env PRIOR_SITEMAP), in preference order:
//   - the previous build's sitemap (e.g. a synced builds/<prev-sha>/sitemap-index.xml
//     or its S3/CloudFront URL) — set this in CI when the prev sha is known;
//   - otherwise it DEFAULTS to the production URL below.
//   - set PRIOR_SITEMAP=skip to bypass (first-ever deploy / bootstrap).
// New build sitemaps: dist/sitemap-index.xml (+ children). Redirects:
// dist/_redirect-map.json ({ redirects: [{ from, to }, ...] }).
//
// Fails closed: exits non-zero on any coverage gap, and also if the prior source
// is set/defaulted but cannot be loaded (use PRIOR_SITEMAP=skip to opt out).
import { access, readFile } from "node:fs/promises";
import path from "node:path";

const DIST_DIR = path.resolve("dist");
const DEFAULT_PRIOR = "https://www.policeconduct.org/sitemap-index.xml";

const toPath = (loc) => {
  try {
    return new URL(loc).pathname;
  } catch {
    return String(loc || "").trim();
  }
};

const extractLocs = (xml) =>
  [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);

const readSource = async (source, childRef) => {
  // childRef is a <loc> from the index; resolve relative to the source kind.
  if (/^https?:\/\//i.test(source)) {
    const url = childRef ?? source;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch ${url} -> HTTP ${res.status}`);
    return res.text();
  }
  // Local: index at `source`; children are sibling files by basename.
  const dir = path.dirname(path.resolve(source));
  const file = childRef
    ? path.join(dir, path.basename(toPath(childRef)))
    : path.resolve(source);
  return readFile(file, "utf8");
};

// A sitemap index points at child sitemaps; a urlset lists page URLs.
const loadSitemapPaths = async (source) => {
  const indexXml = await readSource(source);
  const childRefs = extractLocs(indexXml).filter((l) =>
    /sitemap.*\.xml$/i.test(l),
  );
  const paths = new Set();
  if (childRefs.length) {
    for (const ref of childRefs) {
      const childXml = await readSource(source, ref);
      for (const loc of extractLocs(childXml)) paths.add(toPath(loc));
    }
  } else {
    // Already a urlset (no children).
    for (const loc of extractLocs(indexXml)) paths.add(toPath(loc));
  }
  return paths;
};

// A missing or unreadable map must fail: read as empty, every retired URL
// would look uncovered for the wrong reason, or a broken build would pass.
const loadRedirects = async () => {
  const mapPath = path.join(DIST_DIR, "_redirect-map.json");
  const { redirects: list } = JSON.parse(await readFile(mapPath, "utf8"));
  if (!Array.isArray(list)) {
    throw new Error(`${mapPath} must contain a redirects array.`);
  }
  const map = new Map();
  for (const entry of list) {
    if (entry && entry.from && entry.to)
      map.set(toPath(entry.from), toPath(entry.to));
  }
  return map;
};

const hasGeneratedRoute = async (route) => {
  const file = path.resolve(DIST_DIR, `.${route}`, "index.html");
  if (!file.startsWith(`${DIST_DIR}${path.sep}`)) return false;
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
};

const loadAbsences = async () => {
  const entries = JSON.parse(await readFile("route-absences.json", "utf8"));
  if (!Array.isArray(entries)) {
    throw new Error(
      "route-absences.json must contain an array of { path, reason } entries.",
    );
  }
  const paths = new Set();
  for (const entry of entries) {
    if (
      typeof entry?.path !== "string" ||
      !/^\/(?:[^/\s*?#]+\/)*$/.test(entry.path) ||
      typeof entry.reason !== "string" ||
      !entry.reason.trim()
    ) {
      throw new Error(
        "Each route-absences.json entry needs an exact /path/ and a nonempty reason.",
      );
    }
    paths.add(entry.path);
  }
  return paths;
};

const loadPagePath = async () => {
  const entries = JSON.parse(
    await readFile(path.resolve(".release", "page-path.json"), "utf8"),
  );
  const statuses = new Set(["published", "aged_out"]);
  if (
    !Array.isArray(entries) ||
    !entries.every(
      (entry) => typeof entry?.path === "string" && statuses.has(entry.status),
    )
  ) {
    throw new Error(
      ".release/page-path.json must contain an array of { path, status } entries with status published or aged_out.",
    );
  }
  return new Map(entries.map((entry) => [entry.path, entry.status]));
};

const main = async () => {
  const prior = process.env.PRIOR_SITEMAP?.trim() || DEFAULT_PRIOR;
  if (prior.toLowerCase() === "skip" || prior.toLowerCase() === "none") {
    console.log("PRIOR_SITEMAP=skip — bypassing redirect-coverage guard.");
    return;
  }
  console.log(`Prior routes from: ${prior}`);

  let priorPaths;
  try {
    priorPaths = await loadSitemapPaths(prior);
  } catch (error) {
    console.error(
      `Could not load prior sitemap (${prior}): ${error.message}\n` +
        "Set PRIOR_SITEMAP to the previous build's sitemap, or PRIOR_SITEMAP=skip to bypass.",
    );
    process.exitCode = 1;
    return;
  }
  const [newPaths, redirects, absences, pagePath] = await Promise.all([
    loadSitemapPaths(path.join(DIST_DIR, "sitemap-index.xml")),
    loadRedirects(),
    loadAbsences(),
    loadPagePath(),
  ]);
  const redirectSources = new Set(redirects.keys());

  const failures = [];

  // (b*) Every redirect must land on a real, terminal route — even ones whose
  // source is not in the prior sitemap. Single hop: target is a route and not
  // itself a redirect source.
  for (const [from, to] of redirects) {
    if (!newPaths.has(to) && !(await hasGeneratedRoute(to))) {
      failures.push(
        `redirect ${from} -> ${to}: target is not a route in this build`,
      );
    } else if (redirectSources.has(to)) {
      failures.push(
        `redirect ${from} -> ${to}: target is itself a redirect (chain/cycle)`,
      );
    }
  }

  const isPageRemoved = async (p) => {
    const suffix = p.match(/^(.*\/)(page\/\d+|watch\/[^/]+)\/$/);
    const pageUrl = suffix ? suffix[1] : p;
    if (pagePath.get(pageUrl) === "aged_out") return true;
    return (
      suffix?.[2].startsWith("page/") === true &&
      (newPaths.has(pageUrl) || (await hasGeneratedRoute(pageUrl)))
    );
  };

  // Current routes and redirects take precedence over an old absence record.
  let covered = 0;
  let absent = 0;
  for (const p of priorPaths) {
    if (newPaths.has(p) || (await hasGeneratedRoute(p))) continue;
    let to = redirects.get(p);
    if (!to) {
      let slash = p.lastIndexOf("/");
      while (slash >= 0 && !to) {
        to = redirects.get(p.slice(0, slash + 1) + "*");
        if (slash === 0) break;
        slash = p.lastIndexOf("/", slash - 1);
      }
    }
    if (to) {
      covered += 1; // target validity already checked above
    } else if (absences.has(p)) {
      absent += 1;
    } else if (await isPageRemoved(p)) {
      absent += 1;
    } else {
      failures.push(
        `missing route with no redirect or recorded absence (would 404): ${p}`,
      );
    }
  }

  console.log(
    `redirect coverage: ${priorPaths.size} prior URLs, ${newPaths.size} current routes, ` +
      `${redirects.size} redirects, ${covered} prior URLs covered by redirect, ` +
      `${absent} prior URLs accounted for as absent (404).`,
  );

  if (failures.length) {
    console.error(`Redirect-coverage guard failed (${failures.length}):`);
    for (const f of failures) console.error(`- ${f}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    "Redirect-coverage guard passed: every prior URL is accounted for.",
  );
};

main().catch((error) => {
  console.error(error?.message || error);
  process.exitCode = 1;
});
