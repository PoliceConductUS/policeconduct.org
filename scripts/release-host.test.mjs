import assert from "node:assert/strict";
import test from "node:test";
import { isReleaseHost } from "../src/lib/client/release-host.js";

test("release hosts are one folder label under release.policeconduct.org", () => {
  for (const hostname of [
    "abc1234.release.policeconduct.org",
    "ABC1234.RELEASE.POLICECONDUCT.ORG",
    "0123456789abcdef0123456789abcdef01234567.release.policeconduct.org",
    "gfn.release.policeconduct.org",
  ]) {
    assert.equal(isReleaseHost(hostname), true, hostname);
  }
});

test("other hosts keep analytics and Sentry", () => {
  for (const hostname of [
    "policeconduct.org",
    "www.policeconduct.org",
    "release.policeconduct.org",
    "a.b.release.policeconduct.org",
    "-abc.release.policeconduct.org",
    "pr-42.preview.policeconduct.org",
    "localhost",
    "abc1234.release.policeconduct.org.evil.example",
    "",
  ]) {
    assert.equal(isReleaseHost(hostname), false, hostname);
  }
});
