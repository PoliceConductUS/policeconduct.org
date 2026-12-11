import assert from "node:assert/strict";
import test from "node:test";

// The database module needs a URL to load. This test never connects.
process.env.DATABASE_URL ??= "postgresql://unused.invalid/unused";
const { headVersion } = await import("./data-version.js");

const row = (version, previous_version = null) => ({
  version,
  previous_version,
});

test("the data version is the entry no other entry follows", () => {
  assert.equal(
    headVersion([
      row("000002", "000001"),
      row("000003", "000002"),
      row("000001"),
    ]),
    "000003",
  );
});

test("an empty ledger has no data version", () => {
  assert.throws(() => headVersion([]), /found 0/);
});

test("two chains have no single data version", () => {
  assert.throws(
    () => headVersion([row("000001"), row("000002", "000001"), row("x1")]),
    /found 2/,
  );
});
