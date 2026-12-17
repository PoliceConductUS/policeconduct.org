import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { checkSite } from "./check-redirects.mjs";

const answers = {
  "/a/": [301, "/new-a/"],
  "/b/": [301, "/wrong/"],
  "/c/": [404],
  "/d/": [302, "/new-d/"],
};

async function check(t, options) {
  const seen = [];
  const server = createServer((request, response) => {
    seen.push(request.url);
    const [status, location] = answers[request.url] ?? [301, "/new/"];
    response.writeHead(status, location ? { location } : {});
    response.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const result = await checkSite({
    origin: `http://127.0.0.1:${server.address().port}`,
    pace: { intervalMs: 0, retryMs: 0 },
    log: () => {},
    ...options,
  });
  return { ...result, seen };
}

test("only a 301 to the listed target passes", async (t) => {
  const { checked, failures } = await check(t, {
    redirects: {
      "/a/": "/new-a/",
      "/b/": "/new-b/",
      "/c/": "/new-c/",
      "/d/": "/new-d/",
    },
  });
  assert.equal(checked, 4);
  assert.deepEqual(failures, ["/b/", "/c/", "/d/"]);
});

test("a limit checks that many, spread over the set", async (t) => {
  const redirects = Object.fromEntries(
    Array.from({ length: 10 }, (_, index) => [`/p${index}/`, "/new/"]),
  );
  const { seen, failures } = await check(t, { redirects, limit: 3 });
  assert.deepEqual(seen, ["/p0/", "/p3/", "/p6/"]);
  assert.deepEqual(failures, []);
});
