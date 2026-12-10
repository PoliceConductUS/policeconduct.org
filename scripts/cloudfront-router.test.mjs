import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { redirectObjectKey } from "./redirect-object-key.mjs";

const source = await readFile(
  new URL(
    "../infrastructure/bootstrap-policeconduct/functions/router.js",
    import.meta.url,
  ),
  "utf8",
);

function router(entries = {}, options = {}) {
  const releaseKeys = {
    current: "prod-one",
    ...entries,
  };
  const kvs = {
    async exists(key) {
      options.onKey?.(key);
      if (options.existsError) throw options.existsError;
      return Object.hasOwn(releaseKeys, key);
    },
    async get(key) {
      options.onKey?.(key);
      if (options.getError) throw options.getError;
      if (!Object.hasOwn(releaseKeys, key)) throw new Error("Key not found");
      return releaseKeys[key];
    },
  };
  const rendered = source
    .replace('import cf from "cloudfront";', "")
    .replaceAll("${domain_name}", "example.org")
    .replaceAll(
      "${canonical_host}",
      options.canonicalHost ?? "www.example.org",
    );
  const context = vm.createContext({ cf: { kvs: () => kvs } });
  vm.runInContext(rendered, context);
  return (host, uri, querystring = {}) =>
    context.handler({
      request: { uri, headers: { host: { value: host } }, querystring },
    });
}

for (const [host, prefix] of [
  ["www.example.org", "/prod-one/build"],
  ["pr-42.preview.example.org", "/pr-42/build"],
  ["release-one.release.example.org", "/release-one/build"],
]) {
  test(`${host}: a path becomes its file name in the build`, async () => {
    const run = router();
    for (const [uri, file] of [
      ["/", "/index.html"],
      ["/current/", "/current/index.html"],
      ["/current", "/current/index.html"],
      ["/v1.0/current", "/v1.0/current/index.html"],
      ["/assets/site.css", "/assets/site.css"],
      ["/current/index.html", "/current/index.html"],
      ["/old/page/2/", "/old/page/2/index.html"],
    ]) {
      assert.equal((await run(host, uri)).uri, prefix + file);
      assert.equal(`/${redirectObjectKey(uri)}`, file);
    }
  });

  test(`${host}: store failures remain errors`, async () => {
    await assert.rejects(
      router({}, { existsError: new Error("KVS unavailable") })(
        host,
        "/current/",
      ),
      /KVS unavailable/,
    );
  });

  test(`${host}: redirects are never read from the store`, async () => {
    const keys = [];
    await router({}, { onKey: (key) => keys.push(key) })(host, "/old/page/2/");
    assert.ok(keys.length > 0);
    assert.deepEqual(
      keys.filter((key) => key.startsWith("r:")),
      [],
    );
  });
}

test("apex canonicalization preserves the original path and repeated query values", async () => {
  const response = await router()("example.org", "/old/", {
    tag: { value: "one", multiValue: [{ value: "one" }, { value: "two" }] },
  });
  assert.equal(response.statusCode, 301);
  assert.equal(
    response.headers.location.value,
    "https://www.example.org/old/?tag=one&tag=two",
  );
});

test("unrelated domains and malformed preview hosts cannot read the origin", async () => {
  const run = router();
  for (const host of [
    "pr-42.preview.other.org",
    "pr-42.preview.example.org.evil.test",
    "nested.pr-42.preview.example.org",
    "preview.example.org",
    "-bad.preview.example.org",
    "bad-.release.example.org",
    `${"a".repeat(64)}.preview.example.org`,
    "unrelated.example.org",
    "sha-123.builds.example.org",
  ]) {
    assert.equal((await run(host, "/current/")).statusCode, 404);
  }
});

test("host selection is case-insensitive", async () => {
  assert.equal(
    (await router()("PR-42.PREVIEW.EXAMPLE.ORG", "/old/")).uri,
    "/pr-42/build/old/index.html",
  );
});

for (const [host, releaseId] of [
  ["www.example.org", "prod-one"],
  ["pr-42.preview.example.org", "pr-42"],
  ["release-one.release.example.org", "release-one"],
]) {
  test(
    host + " selects overrides without exposing release data or bodies",
    async () => {
      const run = router({ ["o:" + releaseId + ":/profile/index.html"]: "1" });
      for (const path of ["/profile/", "/profile", "/profile/index.html"]) {
        assert.equal(
          (await run(host, path)).uri,
          "/" + releaseId + "/override/profile/index.html",
        );
      }
      for (const path of [
        "/builds/" + releaseId + "/data/profile/index.json",
        "/data/dynamic.json",
        "/evidence/body.txt",
        "/" + releaseId + "/override/profile/index.html",
        "/" + releaseId + "/redirect/_redirect-map.json",
        "/../data/dynamic.json",
        "/%2e%2e/data/dynamic.json",
      ]) {
        assert.equal((await run(host, path)).statusCode, 404, path);
      }
    },
  );
}
test("promotion changes the served cache key without leaking prior overrides", async () => {
  const entries = { "o:prod-one:/index.html": "1" };
  assert.equal(
    (await router(entries)("www.example.org", "/")).uri,
    "/prod-one/override/index.html",
  );
  assert.equal(
    (await router({ ...entries, current: "prod-two" })("www.example.org", "/"))
      .uri,
    "/prod-two/build/index.html",
  );
});

test("the private snapshot pins the served release, and a publication clears cached versions", async () => {
  const releaseId = "prod temp#%2F";
  let current = releaseId;
  const entries = { current };
  const savedPaths = new Set();
  const cache = new Map();
  const origin = new Map([
    ["/" + releaseId + "/build/profile/index.html", "original"],
  ]);
  const override = "/" + releaseId + "/override/profile/index.html";
  const service =
    await import("../infrastructure/bootstrap-policeconduct/lambdas/release-api/service.mjs");
  const invoke = service.createHandler({
    privateBucket: "private-production",
    readCurrent: async () => current,
    verifyOverride: async (key) => assert.ok(origin.has("/" + key)),
    releasePage: async (key) => {
      savedPaths.add(key);
      entries[key] = "1";
    },
    invalidate: async (paths) => {
      for (const path of paths) cache.delete(path);
      return "refresh-id";
    },
  });
  const fetchPage = async () => {
    const key = (await router(entries)("www.example.org", "/profile/")).uri;
    if (!cache.has(key)) cache.set(key, origin.get(decodeURIComponent(key)));
    return cache.get(key);
  };
  const snapshot = await invoke({ operation: "release-snapshot" });
  assert.deepEqual(snapshot, {
    releaseId,
    roster: {
      bucket: "private-production",
      key: "builds/" + releaseId + "/data/dynamic.json",
    },
  });
  assert.equal(await fetchPage(), "original");
  for (const body of ["first update", "second update"]) {
    origin.set(override, body);
    assert.deepEqual(
      await invoke({ operation: "publish-page", releaseId, path: "/profile/" }),
      { invalidationId: "refresh-id" },
    );
    assert.equal(await fetchPage(), body);
  }
  current = "next-release";
  await assert.rejects(
    invoke({ operation: "publish-page", releaseId, path: "/profile/" }),
    /current production release/,
  );
  assert.equal(savedPaths.size, 1);
});

test("preview and release hosts serve their folders without reading a pointer", async () => {
  const run = router(
    { "current:gfn": "obsolete", "current:main": "obsolete" },
    { getError: new Error("Unexpected pointer lookup") },
  );
  for (const [host, folder] of [
    ["main.preview.example.org", "main"],
    ["gfn.preview.example.org", "gfn"],
    ["gfn.release.example.org", "gfn"],
    [`${"a".repeat(63)}.preview.example.org`, "a".repeat(63)],
  ]) {
    assert.equal(
      (await run(host, "/")).uri,
      "/" + folder + "/build/index.html",
    );
  }
});

test("named folders remain one URL segment while override keys use the literal name", async () => {
  const folder = "release 1#%2F";
  const run = router({
    current: folder,
    ["o:" + folder + ":/index.html"]: "1",
  });
  assert.equal(
    (await run("www.example.org", "/")).uri,
    "/release%201%23%252F/override/index.html",
  );
});

for (const host of [
  "pr-42.preview.example.org",
  "gfn.release.example.org",
  "unrelated.example.com",
]) {
  test(`${host}: robots.txt denies all crawlers instead of serving the build's file`, async () => {
    const response = await router()(host, "/robots.txt");
    assert.equal(response.statusCode, 200);
    assert.equal(
      response.headers["content-type"].value.startsWith("text/plain"),
      true,
    );
    assert.equal(response.body.data, "User-agent: *\nDisallow: /\n");
  });
}

test("bare preview and release reject page and robots requests without a store read", async () => {
  const failure = new Error("Unexpected store lookup");
  const run = router({}, { existsError: failure, getError: failure });
  for (const host of ["preview.example.org", "release.example.org"]) {
    for (const path of ["/", "/robots.txt"]) {
      assert.equal((await run(host, path)).statusCode, 404);
    }
  }
});

test("production hosts serve the build's own robots.txt", async () => {
  const canonical = await router()("www.example.org", "/robots.txt");
  assert.equal(canonical.uri, "/prod-one/build/robots.txt");
  const apex = await router({}, { canonicalHost: "example.org" })(
    "example.org",
    "/robots.txt",
  );
  assert.equal(apex.uri, "/prod-one/build/robots.txt");
});
