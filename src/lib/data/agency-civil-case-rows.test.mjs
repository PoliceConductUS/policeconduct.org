import assert from "node:assert/strict";
import test from "node:test";

import {
  buildAgencyCivilCaseRows,
  buildStaffOtherJobCaseRows,
  lastAgencyCivilCasesPage,
} from "./agency-civil-case-rows.ts";

const link = (overrides = {}) => ({
  civil_case_id: "case-1",
  slug: "case-one",
  title: "Case One",
  cause_number: "1:24-cv-00001",
  filed_date: "2024-05-01",
  date_terminated: null,
  court: "Example District Court",
  outcome: null,
  case_path: "/civil-cases/case-one/",
  personnel_id: "person-1",
  first_name: "Pat",
  last_name: "Example",
  personnel_path: "/personnel/pat-example/",
  case_agency_id: "agency-b",
  case_agency_name: "Agency B",
  case_agency_path: "/tx/x/y/agency-b/",
  ...overrides,
});

test("groups links into one row per case", () => {
  const rows = buildStaffOtherJobCaseRows([
    link(),
    link({ personnel_id: "person-2", first_name: "Sam" }),
  ]);
  assert.equal(rows.length, 1);
  assert.deepEqual(
    rows[0].staff.map((person) => person.id),
    ["person-1", "person-2"],
  );
});

test("lists every case agency once per person", () => {
  const rows = buildStaffOtherJobCaseRows([
    link(),
    link({ case_agency_id: "agency-c", case_agency_name: "Agency C" }),
    link(),
  ]);
  assert.equal(rows[0].staff.length, 1);
  assert.deepEqual(
    rows[0].staff[0].caseAgencies.map((agency) => agency.id),
    ["agency-b", "agency-c"],
  );
});

test("links a case agency, person and case only when its page is published", () => {
  const [linked] = buildStaffOtherJobCaseRows([link()]);
  assert.equal(linked.caseUrl, "/civil-cases/case-one/");
  assert.equal(linked.staff[0].href, "/personnel/pat-example/");
  assert.equal(linked.staff[0].caseAgencies[0].href, "/tx/x/y/agency-b/");

  const [text] = buildStaffOtherJobCaseRows([
    link({ case_path: null, personnel_path: null, case_agency_path: null }),
  ]);
  assert.equal(text.caseUrl, null);
  assert.equal(text.staff[0].href, null);
  assert.equal(text.staff[0].caseAgencies[0].href, null);
});

test("shows names as stored, first name then last name", () => {
  const [row] = buildStaffOtherJobCaseRows([
    link({ first_name: "PAT", last_name: "example", case_agency_name: "X PD" }),
  ]);
  assert.equal(row.staff[0].name, "PAT example");
  assert.equal(row.staff[0].caseAgencies[0].name, "X PD");
});

test("orders staff by last name, then first name", () => {
  const [row] = buildStaffOtherJobCaseRows([
    link({ personnel_id: "p-z", first_name: "Ann", last_name: "Zed" }),
    link({ personnel_id: "p-b", first_name: "Cy", last_name: "Bee" }),
    link({ personnel_id: "p-a", first_name: "Al", last_name: "Bee" }),
  ]);
  assert.deepEqual(
    row.staff.map((person) => person.id),
    ["p-a", "p-b", "p-z"],
  );
});

test("orders newest filed date first, then title", () => {
  const rows = buildStaffOtherJobCaseRows([
    link({
      civil_case_id: "b",
      slug: "b",
      title: "B",
      filed_date: "2019-01-01",
    }),
    link({
      civil_case_id: "c",
      slug: "c",
      title: "C",
      filed_date: "2021-01-01",
    }),
    link({
      civil_case_id: "a",
      slug: "a",
      title: "A",
      filed_date: "2024-05-01",
    }),
    link({
      civil_case_id: "e",
      slug: "e",
      title: "Bz",
      filed_date: "2021-01-01",
    }),
  ]);
  assert.deepEqual(
    rows.map((row) => row.slug),
    ["a", "e", "c", "b"],
  );
});

test("throws when a case has no linked person", () => {
  assert.throws(
    () =>
      buildStaffOtherJobCaseRows([
        link({ personnel_id: null, first_name: null, last_name: null }),
      ]),
    /case-1.*personnel/,
  );
});

test("throws when a linked person has no name", () => {
  assert.throws(
    () =>
      buildStaffOtherJobCaseRows([link({ first_name: "", last_name: null })]),
    /case-1.*name/,
  );
});

test("throws when the case agency is missing", () => {
  assert.throws(
    () => buildStaffOtherJobCaseRows([link({ case_agency_name: null })]),
    /case-1.*agency/,
  );
});

test("throws when a required case field is missing", () => {
  for (const field of ["slug", "title", "filed_date"]) {
    assert.throws(
      () => buildStaffOtherJobCaseRows([link({ [field]: "" })]),
      new RegExp(`case-1.*${field}`),
    );
  }
});

test("lastAgencyCivilCasesPage follows the longer list", () => {
  assert.equal(lastAgencyCivilCasesPage([0, 0], 50), 1);
  assert.equal(lastAgencyCivilCasesPage([50, 0], 50), 1);
  assert.equal(lastAgencyCivilCasesPage([51, 3], 50), 2);
  assert.equal(lastAgencyCivilCasesPage([3, 101], 50), 3);
});

test("buildAgencyCivilCaseRows throws when a linked person has no name", () => {
  const data = {
    civilCases: [
      {
        id: "case-9",
        slug: "case-nine",
        title: "Case Nine",
        filed_date: "2024-01-01",
        caseUrl: null,
        officers: [{ id: "person-9", first_name: null, last_name: "" }],
      },
    ],
  };
  assert.throws(() => buildAgencyCivilCaseRows(data), /case-9.*name/);
});

test("buildAgencyCivilCaseRows throws when a linked person has no id", () => {
  const data = {
    civilCases: [
      {
        id: "case-9",
        slug: "case-nine",
        title: "Case Nine",
        filed_date: "2024-01-01",
        caseUrl: null,
        officers: [{ id: "", first_name: "Pat", last_name: "Example" }],
      },
    ],
  };
  assert.throws(() => buildAgencyCivilCaseRows(data), /case-9.*id/);
});
