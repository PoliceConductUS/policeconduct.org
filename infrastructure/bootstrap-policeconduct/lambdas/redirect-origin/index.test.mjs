import assert from "node:assert/strict";
import test from "node:test";
import { handler } from "./index.mjs";

const eventFor = (uri, customHeaders = {}) => ({
  Records: [
    {
      cf: {
        request: {
          method: "GET",
          uri,
          querystring: "",
          headers: {},
          origin: { s3: { customHeaders, path: "" } },
        },
      },
    },
  ],
});
const redirectOrigin = {
  "x-site-origin": [{ key: "x-site-origin", value: "redirect" }],
};

test("the first origin's request is returned unchanged", async () => {
  const event = eventFor("/pr-58/build/old/index.html");
  const before = structuredClone(event.Records[0].cf.request);
  assert.deepEqual(await handler(event), before);
});

for (const [from, to] of [
  ["/pr-58/build/old/index.html", "/pr-58/redirect/old/index.html"],
  ["/pr-58/override/old/index.html", "/pr-58/redirect/old/index.html"],
  ["/pr-58/build/_redirect-map.json", "/pr-58/redirect/_redirect-map.json"],
  ["/pr-58/build/a/build/b/index.html", "/pr-58/redirect/a/build/b/index.html"],
  ["/pr-58/redirect/old/index.html", "/pr-58/redirect/old/index.html"],
  ["/404.html", "/404.html"],
]) {
  test(`the redirect origin asks for ${to} instead of ${from}`, async () => {
    const request = await handler(eventFor(from, redirectOrigin));
    assert.equal(request.uri, to);
  });
}
