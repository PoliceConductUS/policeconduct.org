import assert from "node:assert/strict";
import test from "node:test";
import { pageIdentities } from "./page-identity.js";

const row = (path, page_type, entity_kind, entity_id) => ({
  path,
  page_type,
  entity_kind,
  entity_id,
});
const rows = [
  row("/tx/travis-county/austin/austin-pd/", "agency", "Agency", "a1"),
  row("/tx/travis-county/austin/austin-pd/personnel/", "topic", "Agency", "a1"),
  row("/tx/", "location", "Location", "l1"),
  row("/tx/counties/", "location_list", "Location", "l1"),
  row("/tx/reports/2022/", "report_archive", "Location", "l1"),
];

test("a record's own page and the pages below it have different identities", () => {
  const identities = pageIdentities(rows);
  assert.deepEqual(identities.get("/tx/travis-county/austin/austin-pd/"), {
    propertyID: "policeconduct.org/Agency/",
    value: "a1",
  });
  assert.deepEqual(
    identities.get("/tx/travis-county/austin/austin-pd/personnel/"),
    { propertyID: "policeconduct.org/Agency/personnel/", value: "a1" },
  );
  assert.equal(
    identities.get("/tx/reports/2022/").propertyID,
    "policeconduct.org/Location/reports/2022/",
  );
  assert.equal(identities.get("/faq/"), undefined);
});

test("an identity does not change when the record's page moves", () => {
  const moved = rows.map((entry) => ({
    ...entry,
    path: entry.path.replace("/travis-county/", "/williamson-county/"),
  }));
  assert.deepEqual(
    pageIdentities(moved).get(
      "/tx/williamson-county/austin/austin-pd/personnel/",
    ),
    pageIdentities(rows).get("/tx/travis-county/austin/austin-pd/personnel/"),
  );
});

test("a page outside its record's own page fails", () => {
  assert.throws(
    () =>
      pageIdentities([
        ...rows,
        row("/ok/counties/", "location_list", "Location", "l1"),
      ]),
    /\/ok\/counties\/ is not below its record's own page/,
  );
});

test("a record with no page of its own or with two fails", () => {
  assert.throws(
    () =>
      pageIdentities([row("/ok/counties/", "location_list", "Location", "l2")]),
    /not below its record's own page/,
  );
  assert.throws(
    () =>
      pageIdentities([...rows, row("/texas/", "location", "Location", "l1")]),
    /two pages of its own: \/tx\/ and \/texas\//,
  );
});

test("two pages with one identity fail", () => {
  assert.throws(
    () => pageIdentities([...rows, rows[1]]),
    /Two pages share one identity/,
  );
});
