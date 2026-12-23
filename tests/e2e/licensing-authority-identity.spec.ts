import { expect, test } from "@playwright/test";
import { requireStateAuthority } from "../../src/lib/data/licensing-authority";

const authority = {
  id: "authority-fixture",
  name: "State Board",
  abbreviation: "SB",
  website: "https://example.org/",
  statePath: "/fixture/",
  statePagePath: "/fixture/",
  stateName: "Fixture State",
  path: "/fixture/licensing-authority/",
  locationPathId: "location-fixture",
};
test("resolves an exact state authority", () => {
  expect(requireStateAuthority([authority], "/fixture/")).toEqual(authority);
});
for (const fixture of [
  { name: "missing", rows: [] },
  { name: "duplicate", rows: [authority, { ...authority, id: "second" }] },
  { name: "wrong path", rows: [{ ...authority, statePath: "/other/" }] },
  {
    name: "wrong page path",
    rows: [{ ...authority, path: "/fixture/other/" }],
  },
]) {
  test(`rejects ${fixture.name} authority identity`, () => {
    expect(() => requireStateAuthority(fixture.rows, "/fixture/")).toThrow();
  });
}
