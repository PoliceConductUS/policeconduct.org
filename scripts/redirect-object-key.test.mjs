import assert from "node:assert/strict";
import test from "node:test";
import {
  assertRedirectPath,
  redirectObjectKey,
} from "./redirect-object-key.mjs";

for (const [path, key] of [
  ["/", "index.html"],
  ["/a/b/", "a/b/index.html"],
  ["/a/b", "a/b/index.html"],
  ["/a/b.xml", "a/b.xml"],
  ["/a.b/c/", "a.b/c/index.html"],
]) {
  test(`${path} is stored as ${key}`, () => {
    assert.equal(redirectObjectKey(path), key);
  });
}

test("valid old and new paths pass", () => {
  for (const path of ["/", "/a/b/", "/a/b.xml", "/a-b/c_d/"])
    assertRedirectPath(path);
});

for (const path of [
  undefined,
  "",
  "a/",
  "/a",
  "//a/",
  "/a//b/",
  "/a/../b/",
  "/a/./",
  "/a b/",
  "/a?b/",
  "/a#b/",
  "/a\\b/",
  "/caf%C3%A9/",
  "/café/",
  "https://example.org/",
]) {
  test(`${JSON.stringify(path)} is refused`, () => {
    assert.throws(() => assertRedirectPath(path), /Invalid redirect path/);
  });
}
