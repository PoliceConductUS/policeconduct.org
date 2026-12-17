import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { postJson } from "../src/lib/client/post-json.ts";

test("a form request carries the hash of the exact bytes it sends", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    return new Response("{}");
  });
  const value = { name: "José Ñandú 警察 👮", text: "line\nbreak" };
  const controller = new AbortController();
  await postJson("/api/forms/draft", value, { signal: controller.signal });
  const [[url, init]] = calls;
  assert.equal(url, "/api/forms/draft");
  assert.equal(init.method, "POST");
  assert.equal(init.signal, controller.signal);
  assert.equal(init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(Buffer.from(init.body).toString("utf8")), value);
  assert.equal(
    init.headers["x-amz-content-sha256"],
    createHash("sha256").update(init.body).digest("hex"),
  );
});

test("a failed request reaches the caller", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new DOMException("Stopped", "AbortError");
  });
  await assert.rejects(postJson("/api/forms/submit", {}), {
    name: "AbortError",
  });
});
