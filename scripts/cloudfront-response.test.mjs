import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(
  new URL(
    "../infrastructure/bootstrap-policeconduct/functions/viewer-response.js",
    import.meta.url,
  ),
  "utf8",
);
const context = vm.createContext({});
vm.runInContext(source, context);
const run = (headers, querystring = {}) =>
  JSON.parse(
    JSON.stringify(
      context.handler({
        request: { uri: "/pr-58/build/old/index.html", querystring },
        response: { statusCode: 200, statusDescription: "OK", headers },
      }),
    ),
  );

test("a page passes through unchanged", () => {
  const headers = { "content-type": { value: "text/html" } };
  assert.deepEqual(run(headers), {
    statusCode: 200,
    statusDescription: "OK",
    headers,
  });
});

test("a redirect file becomes a 301 without its metadata header or validators", () => {
  const response = run({
    "x-amz-meta-redirect-location": { value: "/new/" },
    etag: { value: '"d41d8cd98f00b204e9800998ecf8427e"' },
    "last-modified": { value: "Thu, 10 Dec 2026 00:00:00 GMT" },
  });
  assert.equal(response.statusCode, 301);
  assert.deepEqual(response.headers, { location: { value: "/new/" } });
});

test("a redirect keeps the query string and its repeated values", () => {
  const response = run(
    { "x-amz-meta-redirect-location": { value: "/new/" } },
    {
      a: { value: "1", multiValue: [{ value: "1" }, { value: "2" }] },
      b: { value: "x%20y" },
    },
  );
  assert.equal(response.headers.location.value, "/new/?a=1&a=2&b=x%20y");
});
