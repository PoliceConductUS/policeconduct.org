import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import {
  deriveRedirects,
  localTarget,
  ownerQuestion,
  readExclusions,
  run,
  writeRedirects,
  wwwReader,
} from "./build-redirects.mjs";

const site = "https://www.example.org";
const script = (value) =>
  `<script type="application/ld+json">${JSON.stringify(value)}</script>`;
const recordPage = (kind, id, below = "") =>
  script({
    "@type": "WebPage",
    identifier: {
      "@type": "PropertyValue",
      propertyID: `policeconduct.org/${kind}/${below}`,
      value: id,
    },
  });
const listPage = (...paths) =>
  script({
    "@type": "CollectionPage",
    mainEntity: {
      "@type": "ItemList",
      itemListElement: paths.map((item) => ({
        "@type": "ListItem",
        url: site + item,
      })),
    },
  });
const row = (pathname, page_type, entity_kind, entity_id, status) => ({
  path: pathname,
  page_type,
  entity_kind,
  entity_id,
  status: status ?? "published",
});

// Two agencies, one person and one case in the target build.
const austin = "/tx/travis-county/austin/austin-pd/";
const rows = [
  row(austin, "agency", "Agency", "a1"),
  row(`${austin}personnel/`, "topic", "Agency", "a1"),
  row("/personnel/jo-doe/", "personnel", "Personnel", "p1"),
  row("/personnel/gone/", "personnel", "Personnel", "p2", "aged_out"),
  row("/civil-cases/doe-v-city/", "civil_case", "CivilCase", "c1"),
];

async function derive({
  sitemap = ["/"],
  served = [],
  www = {},
  pages = {},
  pageRows = rows,
  exclusions = [],
  answers = [],
} = {}) {
  const built = {
    "/": "",
    ...Object.fromEntries(
      pageRows
        .filter((entry) => entry.status === "published")
        .map((entry) => [entry.path, ""]),
    ),
    ...pages,
  };
  const read = [];
  const asked = [];
  const lines = [];
  const result = await deriveRedirects({
    www: {
      sitemapPaths: async () => sitemap,
      redirects: async () => served,
      page: async (pathname) => {
        read.push(pathname);
        return www[pathname] ?? null;
      },
    },
    target: {
      rows: pageRows,
      isPage: (pathname) => Object.hasOwn(built, pathname),
      html: (pathname) => built[pathname],
    },
    exclusions: new Set(exclusions),
    ask: async (pathname) => {
      asked.push(pathname);
      return answers.shift();
    },
    log: (line) => lines.push(line),
  });
  return {
    ...result,
    redirects: Object.fromEntries(result.redirects),
    noTarget: Object.fromEntries(result.noTarget),
    read,
    asked,
    lines,
  };
}

test("exact redirects are carried and wildcards are dropped", async () => {
  const result = await derive({
    served: [
      { from: "/old/", to: austin },
      { from: "/videos/*", to: "/" },
    ],
  });
  assert.deepEqual(result.redirects, { "/old/": austin });
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.read, []);
});

test("an old path with and without a slash is one redirect", async () => {
  const result = await derive({
    served: [
      { from: "/old", to: austin },
      { from: "/old/", to: austin },
      { from: "/old.html", to: austin },
    ],
  });
  assert.deepEqual(result.redirects, { "/old.html": austin, "/old/": austin });
});

test("two targets for one old path stop the build", async () => {
  await assert.rejects(
    derive({
      served: [
        { from: "/old", to: austin },
        { from: "/old/", to: "/" },
      ],
    }),
    /\/old\/ has two targets on www/,
  );
});

test("an excluded path gets no redirect and its carried redirect goes", async () => {
  const result = await derive({
    sitemap: ["/", "/ak/"],
    served: [{ from: "/old/", to: austin }],
    exclusions: ["/ak/", "/old/"],
  });
  assert.deepEqual(result.redirects, {});
  assert.deepEqual(result.noTarget, { "/ak/": "excluded" });
  assert.deepEqual(result.dropped, [
    { from: "/old/", to: austin, reason: "excluded" },
  ]);
  assert.deepEqual(result.failures, []);
});

test("a carried redirect whose old path is now a page is dropped", async () => {
  const result = await derive({ served: [{ from: austin, to: "/" }] });
  assert.deepEqual(result.redirects, {});
  assert.equal(result.dropped[0].reason, "page");
});

test("aged-out pages and the pages below them are neither read nor asked about", async () => {
  const result = await derive({
    sitemap: ["/personnel/gone/", "/personnel/gone/watch/v1/"],
    served: [{ from: "/personnel/gone/agencies/", to: "/personnel/gone/" }],
  });
  assert.deepEqual(result.noTarget, {
    "/personnel/gone/": "agedOut",
    "/personnel/gone/watch/v1/": "agedOut",
  });
  assert.deepEqual(result.redirects, {});
  assert.deepEqual(result.read, []);
  assert.deepEqual(result.asked, []);
  assert.deepEqual(result.failures, []);
});

test("old video pages get no redirect", async () => {
  const result = await derive({
    sitemap: ["/videos/a/", "/video/b/", "/civil-cases/x/watch/v1/"],
  });
  assert.deepEqual(
    new Set(Object.values(result.noTarget)),
    new Set(["oldVideo"]),
  );
  assert.deepEqual(result.read, []);
});

test("a moved page is found by its identity, with the pages below its record", async () => {
  const old = "/tx/williamson-county/austin/austin-pd/";
  const result = await derive({
    sitemap: [old, `${old}personnel/`],
    www: {
      [old]: recordPage("Agency", "a1"),
      [`${old}personnel/`]: recordPage("Agency", "a1", "personnel/"),
    },
  });
  assert.deepEqual(result.redirects, {
    [old]: austin,
    [`${old}personnel/`]: `${austin}personnel/`,
  });
  assert.equal(result.added, 2);
});

test("a page that moved and then aged out gets no redirect", async () => {
  const result = await derive({
    sitemap: ["/personnel/old-gone/"],
    www: { "/personnel/old-gone/": recordPage("Personnel", "p2") },
  });
  assert.deepEqual(result.noTarget, { "/personnel/old-gone/": "agedOut" });
});

test("a missing old page and a record gone from the target are reported", async () => {
  const result = await derive({
    sitemap: ["/personnel/not-there/", "/personnel/removed/"],
    www: { "/personnel/removed/": recordPage("Personnel", "p9") },
  });
  assert.deepEqual(result.noTarget, {
    "/personnel/not-there/": "missingOnWww",
    "/personnel/removed/": "recordGone",
  });
  assert.deepEqual(result.failures, []);
});

test("a published row without a page fails even with a reason", async () => {
  const result = await derive({
    sitemap: ["/personnel/jo-doe/"],
    pageRows: rows,
    pages: {},
    www: {},
  });
  assert.deepEqual(result.failures, []);
  const lost = await deriveRedirects({
    www: {
      sitemapPaths: async () => ["/personnel/jo-doe/"],
      redirects: async () => [],
      page: async () => null,
    },
    target: { rows, isPage: (pathname) => pathname === "/", html: () => "" },
    exclusions: new Set(),
    ask: async () => "",
    log: () => {},
  });
  assert.deepEqual(lost.failures, [
    "/personnel/jo-doe/: the build has no page for a published row",
  ]);
});

test("a numbered list page goes to the page that now lists its first entry", async () => {
  const pages = {
    "/civil-cases/": listPage("/civil-cases/new-case/"),
    "/civil-cases/page/2/": listPage("/civil-cases/doe-v-city/"),
  };
  const result = await derive({
    sitemap: [
      "/civil-cases/page/3/",
      "/civil-cases/page/4/",
      "/civil-cases/page/5/",
    ],
    pages,
    www: {
      "/civil-cases/page/3/": listPage("/civil-cases/doe-v-city/", "/other/"),
      "/civil-cases/page/4/": listPage("/civil-cases/nowhere/"),
      "/civil-cases/page/5/": "<p>no list</p>",
    },
  });
  assert.deepEqual(result.redirects, {
    "/civil-cases/page/3/": "/civil-cases/page/2/",
  });
  assert.deepEqual(result.noTarget, {
    "/civil-cases/page/4/": "numberedList",
    "/civil-cases/page/5/": "numberedList",
  });
});

test("a numbered list page follows a list and an entry that both moved", async () => {
  const old = "/tx/williamson-county/austin/austin-pd/";
  const result = await derive({
    sitemap: [`${old}personnel/page/2/`],
    pages: { [`${austin}personnel/`]: listPage("/personnel/jo-doe/") },
    www: {
      [`${old}personnel/page/2/`]: listPage("/personnel/doe-jo/"),
      [`${old}personnel/`]: recordPage("Agency", "a1", "personnel/"),
      "/personnel/doe-jo/": recordPage("Personnel", "p1"),
    },
  });
  assert.deepEqual(result.redirects, {
    [`${old}personnel/page/2/`]: `${austin}personnel/`,
  });
});

test("a carried redirect follows its target, or is dropped with it", async () => {
  const result = await derive({
    sitemap: ["/personnel/doe-jo/", "/personnel/removed/"],
    served: [
      { from: "/old-jo/", to: "/personnel/doe-jo/" },
      { from: "/old-removed/", to: "/personnel/removed/" },
    ],
    www: {
      "/personnel/doe-jo/": recordPage("Personnel", "p1"),
      "/personnel/removed/": recordPage("Personnel", "p9"),
    },
  });
  assert.deepEqual(result.redirects, {
    "/old-jo/": "/personnel/jo-doe/",
    "/personnel/doe-jo/": "/personnel/jo-doe/",
  });
  assert.deepEqual(result.repointed, [
    { from: "/old-jo/", to: "/personnel/jo-doe/", was: "/personnel/doe-jo/" },
  ]);
  assert.deepEqual(result.dropped, [
    { from: "/old-removed/", to: "/personnel/removed/", reason: "recordGone" },
  ]);
});

test("a page without an identifier is matched by its last segment and type", async () => {
  const old = "/law-enforcement-agency/tx/austin/austin-pd/";
  const result = await derive({
    sitemap: [old],
    www: { [old]: "<h1>Austin PD</h1>" },
  });
  assert.deepEqual(result.redirects, { [old]: austin });
  assert.deepEqual(result.asked, []);
  assert.match(result.lines[0], /matched by its last segment/);
});

test("other pages without an identifier are asked about after the rest", async () => {
  const html = "<h1>Old</h1>";
  const result = await derive({
    sitemap: ["/unknown-a/", "/unknown-b/", "/personnel/doe-jo/"],
    www: {
      "/unknown-a/": html,
      "/unknown-b/": html,
      "/personnel/doe-jo/": recordPage("Personnel", "p1"),
    },
    answers: [austin, ""],
  });
  assert.deepEqual(result.asked, ["/unknown-a/", "/unknown-b/"]);
  assert.equal(result.read.at(-1), "/personnel/doe-jo/");
  assert.equal(result.redirects["/unknown-a/"], austin);
  assert.deepEqual(result.noTarget, { "/unknown-b/": "ownerNone" });
  assert.deepEqual(result.failures, []);
});

test("a path nobody answered for fails", async () => {
  const result = await derive({
    sitemap: ["/unknown-a/"],
    www: { "/unknown-a/": "<h1>Old</h1>" },
  });
  assert.deepEqual(result.failures, [
    "/unknown-a/: no page, no redirect and no reason",
  ]);
});

test("a path that S3 metadata cannot carry stops the build", async () => {
  await assert.rejects(
    derive({ served: [{ from: "/a b/", to: austin }] }),
    /Invalid redirect path/,
  );
});

test("an answer also settles the numbered pages and redirects that waited for it", async () => {
  const old = "/unknown-list/";
  const html = "<h1>Old</h1>";
  const input = {
    sitemap: [old, `${old}page/2/`],
    served: [
      { from: "/older/", to: old },
      { from: "/oldest/", to: "/not-in-sitemap/" },
    ],
    pages: { [`${austin}personnel/`]: listPage("/personnel/jo-doe/") },
    www: {
      [old]: html,
      [`${old}page/2/`]: listPage("/personnel/jo-doe/"),
      "/not-in-sitemap/": html,
    },
  };
  const result = await derive({
    ...input,
    answers: [`${austin}personnel/`, ""],
  });
  assert.deepEqual(result.asked, [old, "/not-in-sitemap/"]);
  assert.deepEqual(result.redirects, {
    [old]: `${austin}personnel/`,
    [`${old}page/2/`]: `${austin}personnel/`,
    "/older/": `${austin}personnel/`,
  });
  assert.equal(result.dropped[0].reason, "ownerNone");
  assert.deepEqual(result.failures, []);

  const unanswered = await derive(input);
  assert.ok(
    unanswered.failures.includes(
      "redirect /oldest/ -> /not-in-sitemap/: the target is unresolved",
    ),
  );
  assert.ok(
    unanswered.failures.some((line) => line.startsWith(`${old}page/2/`)),
  );
});

test("the owner's answer must be a page, and is stored with its slash", async () => {
  const opened = [];
  const owner = ownerQuestion({
    origin: site,
    isPage: (pathname) => pathname.startsWith("/tx/a"),
    open: (url) => opened.push(url),
    input: Readable.from(["tx/a\n", "/nowhere/\n", "/tx/a\n", "\n"]),
    log: () => {},
  });
  assert.equal(await owner.ask("/old/"), "/tx/a/");
  assert.equal(await owner.ask("/older/"), "");
  assert.equal(await owner.ask("/oldest/"), undefined);
  assert.deepEqual(opened, [
    `${site}/old/`,
    `${site}/older/`,
    `${site}/oldest/`,
  ]);
  owner.close();
});

// --- reading www -----------------------------------------------------------

async function serve(t, respond) {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    respond(request, response, requests);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    reader: wwwReader(origin, { intervalMs: 0, retryMs: 0 }),
    requests,
  };
}

test("the sitemap is read through its index", async (t) => {
  const files = new Map([
    [
      "/sitemap-index.xml",
      `<loc>${site}/sitemap-0.xml</loc><loc>${site}/sitemap-1.xml</loc>`,
    ],
    ["/sitemap-0.xml", `<loc>${site}/first/</loc>`],
    ["/sitemap-1.xml", `<loc>${site}/second/</loc>`],
  ]);
  const { reader } = await serve(t, (request, response) => {
    if (!files.has(request.url)) response.statusCode = 404;
    response.end(files.get(request.url));
  });
  assert.deepEqual(await reader.sitemapPaths(), ["/first/", "/second/"]);
});

test("www that keeps failing stops the build after three tries", async (t) => {
  const { reader, requests } = await serve(t, (_request, response) => {
    response.statusCode = 503;
    response.end();
  });
  await assert.rejects(reader.redirects(), /HTTP 503/);
  assert.equal(requests.length, 3);
});

test("an old page that returns 404 is an answer, a missing list is not", async (t) => {
  const { reader } = await serve(t, (_request, response) => {
    response.statusCode = 404;
    response.end();
  });
  assert.equal(await reader.page("/old/"), null);
  await assert.rejects(reader.redirects(), /HTTP 404/);
});

test("a rate limit waits and does not use up a try", async (t) => {
  const { reader, requests } = await serve(t, (_request, response, seen) => {
    if (seen.length <= 4) {
      response.statusCode = 429;
      response.setHeader("retry-after", "0.001");
    }
    response.end("page");
  });
  assert.equal(await reader.page("/old/"), "page");
  assert.equal(requests.length, 5);
});

test("an empty redirect list stops the build", async (t) => {
  const { reader } = await serve(t, (_request, response) =>
    response.end('{"redirects":[]}'),
  );
  await assert.rejects(reader.redirects(), /lists no redirect/);
});

// --- local files -----------------------------------------------------------

test("a page is an HTML file of the build", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "redirect-target-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "dist/a/b"), { recursive: true });
  await mkdir(path.join(root, ".release"));
  await writeFile(path.join(root, "dist/a/b/index.html"), "built");
  await writeFile(path.join(root, ".release/page-path.json"), "[]");
  const target = localTarget(root);
  assert.equal(target.isPage("/a/b/"), true);
  assert.equal(target.isPage("/a/"), false);
  assert.equal(target.isPage("/A/b/"), false);
  assert.equal(target.html("/a/b/"), "built");
});

test("route-absences.json entries need an exact path and a reason", () => {
  assert.deepEqual(
    readExclusions('[{"path":"/ak/","reason":"Empty state."}]'),
    new Set(["/ak/"]),
  );
  for (const text of [
    "{}",
    '[{"path":"/ak/*","reason":"x"}]',
    '[{"path":"/ak/","reason":" "}]',
  ])
    assert.throws(() => readExclusions(text), /route-absences\.json/);
});

// --- writing ---------------------------------------------------------------

const listOf = (...paths) =>
  JSON.stringify({ redirects: paths.map((from) => ({ from })) });
function memoryBucket(list = null, failOn) {
  const calls = [];
  return {
    calls,
    put: async (key, options) => {
      if (key === failOn) throw new Error(`put ${key} failed`);
      calls.push(["put", key, options]);
    },
    read: async (key) => {
      calls.push(["read", key]);
      return list;
    },
    remove: async (removed) => {
      if (removed.includes(failOn)) throw new Error("delete failed");
      calls.push(["remove", removed]);
    },
  };
}
const redirects = new Map([
  ["/old/", austin],
  ["/old.html", "/"],
]);
const now = new Date("2026-12-10T00:00:00Z");

test("every redirect file is written, earlier redirects go, and the list is last", async () => {
  const bucket = memoryBucket(listOf("/old/", "/stale/"));
  assert.deepEqual(
    await writeRedirects({ bucket, folder: "pr-1", redirects, now }),
    { written: 2, deleted: 1 },
  );
  const puts = bucket.calls.filter(([call]) => call === "put");
  assert.deepEqual(puts[0], [
    "put",
    "pr-1/old/index.html",
    {
      ContentType: "text/html; charset=utf-8",
      Metadata: { "redirect-location": austin },
      Body: "",
      ContentLength: 0,
    },
  ]);
  assert.equal(puts[1][1], "pr-1/old.html");
  assert.deepEqual(bucket.calls.at(-2), ["remove", ["pr-1/stale/index.html"]]);
  assert.equal(bucket.calls.at(-1)[1], "pr-1/_redirect-map.json");
  assert.deepEqual(JSON.parse(bucket.calls.at(-1)[2].Body), {
    generatedAt: "2026-12-10T00:00:00.000Z",
    redirects: [
      { from: "/old/", to: austin, status: 301 },
      { from: "/old.html", to: "/", status: 301 },
    ],
  });
});

for (const failOn of ["pr-1/old/index.html", "pr-1/stale/index.html"]) {
  test(`the list is not written when ${failOn} fails`, async () => {
    const bucket = memoryBucket(listOf("/stale/"), failOn);
    await assert.rejects(
      writeRedirects({ bucket, folder: "pr-1", redirects, now }),
      /failed/,
    );
    assert.ok(
      !bucket.calls.some(
        ([call, key]) => call === "put" && key === "pr-1/_redirect-map.json",
      ),
    );
  });
}

// --- the command -----------------------------------------------------------

async function command(t, { built = "c1", uploaded = "c1" } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), "redirect-command-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "dist/new"), { recursive: true });
  await mkdir(path.join(root, ".release"));
  await writeFile(path.join(root, "dist/new/index.html"), "");
  await writeFile(path.join(root, "route-absences.json"), "[]");
  await writeFile(path.join(root, ".release/page-path.json"), "[]");
  await writeFile(
    path.join(root, ".release/source.json"),
    JSON.stringify({ commit: built }),
  );
  const calls = [];
  const services = {
    root,
    log: () => {},
    commit: () => "c1",
    verifyBuild: (commit, namespace) =>
      calls.push(`verify ${commit} ${namespace}`),
    www: {
      sitemapPaths: async () => {
        calls.push("www");
        return ["/new/"];
      },
      redirects: async () => [{ from: "/old/", to: "/new/" }],
    },
    owner: () => ({ ask: async () => undefined, close: () => {} }),
    site: async (environment) => ({
      bucket: {
        put: async (key) => calls.push(`${environment} put ${key}`),
        read: async () => null,
        commitOf: async (key) => {
          calls.push(`${environment} head ${key}`);
          return uploaded;
        },
      },
      invalidate: () => calls.push(`${environment} invalidate`),
    }),
  };
  return { calls, root, run: (...args) => run(args, services) };
}

test("a preview is written to its own folder in the preview bucket", async (t) => {
  const { calls, run } = await command(t);
  await run("--preview", "pr-58");
  assert.deepEqual(calls, [
    "verify c1 pr-58",
    "www",
    "preview head pr-58/404.html",
    "preview put pr-58/old/index.html",
    "preview put pr-58/_redirect-map.json",
    "preview invalidate",
  ]);
});

test("--derive writes nothing to the site, and --write does not derive again", async (t) => {
  const { calls, run } = await command(t);
  await run("c1", "--derive");
  assert.deepEqual(calls, ["verify c1 prod", "www"]);
  calls.length = 0;
  await run("c1", "--write");
  assert.deepEqual(calls, [
    "verify c1 prod",
    "prod head c1/404.html",
    "prod put c1/old/index.html",
    "prod put c1/_redirect-map.json",
    "prod invalidate",
  ]);
});

test("a local build of another commit is refused", async (t) => {
  const { calls, run } = await command(t, { built: "c0" });
  await assert.rejects(run("c1"), /The local build is c0, not c1/);
  assert.deepEqual(calls, []);
});

test("the saved set of another commit is refused", async (t) => {
  const { calls, root, run } = await command(t);
  await mkdir(path.join(root, ".release/redirect-build"));
  await writeFile(
    path.join(root, ".release/redirect-build/pr-58.json"),
    JSON.stringify({ commit: "c0", redirects: {} }),
  );
  await assert.rejects(
    run("--preview", "pr-58", "--write"),
    /is for c0, not c1/,
  );
  assert.deepEqual(calls, ["verify c1 pr-58"]);
});

test("a folder that holds another commit's build is refused", async (t) => {
  const { calls, run } = await command(t, { uploaded: "c0" });
  await assert.rejects(
    run("--preview", "pr-58"),
    /pr-58\/ holds the build of c0, not c1/,
  );
  assert.deepEqual(calls, [
    "verify c1 pr-58",
    "www",
    "preview head pr-58/404.html",
  ]);
});

for (const args of [
  ["--preview"],
  ["--preview", "X"],
  ["a", "b"],
  ["--force"],
  ["--derive", "--write"],
]) {
  test(`${args.join(" ")} is refused`, async (t) => {
    const { calls, run } = await command(t);
    await assert.rejects(run(...args), /Usage|Invalid preview label/);
    assert.deepEqual(calls, []);
  });
}
