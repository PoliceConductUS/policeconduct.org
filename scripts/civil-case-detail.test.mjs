import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Pool } from "pg";

const root = fileURLToPath(new URL("../", import.meta.url));

// Astro resolves "#src" and the .js import paths of TypeScript sources.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("#src/")) {
      return nextResolve(
        pathToFileURL(`${root}src/${specifier.slice(5)}`).href,
        context,
      );
    }
    if (
      context.parentURL?.endsWith("/civil-litigation-detail.ts") &&
      specifier === "./ai-complaint-summary.js"
    ) {
      return nextResolve("./ai-complaint-summary.ts", context);
    }
    return nextResolve(specifier, context);
  },
});
process.env.DATABASE_URL ||= "postgres://fixture:fixture@127.0.0.1:1/fixture";
const { loadCivilCaseDetail } =
  await import("../src/lib/data/civil-litigation-detail.ts");
hooks.deregister();

const casePath = "/civil-cases/example-case/";
const caseRow = {
  id: "case",
  slug: "example-case",
  title: "Example v. City",
  claims_summary: "Claims",
  filed_date: "2025-01-02",
  location_name: "Texas",
  location_path: null,
  ai_complaint_summary: null,
  complaint_summary_unavailability: null,
};

function serveCase(
  t,
  { row = caseRow, officers = [], agencies = [], locationPathIds = [] } = {},
) {
  t.mock.method(Pool.prototype, "connect", async () => ({
    release() {},
    async query(sql, parameters) {
      assert.doesNotMatch(sql, /build_page_payload/);
      for (const join of sql.matchAll(/join public\.page_path (\w+)/g)) {
        assert.match(
          sql,
          new RegExp(`${join[1]}\\.status = 'published'`),
          "every page_path join must require a published row",
        );
      }
      if (sql.includes("from public.site_civil_case_page")) {
        assert.deepEqual(parameters, [casePath]);
        assert.match(sql, /page_type = 'civil_case'/);
        assert.match(sql, /entity_kind = 'CivilCase'/);
        assert.match(sql, /page_type = 'location'/);
        return { rows: row ? [row] : [] };
      }
      if (sql.includes("from public.civil_case_links")) {
        return { rows: [] };
      }
      if (sql.includes("from public.civil_case_personnel")) {
        assert.deepEqual(parameters, ["case"]);
        assert.match(sql, /join public\.agency_personnel/);
        assert.match(sql, /join public\.agency agency/);
        assert.match(sql, /agency\.location_path_id/);
        assert.doesNotMatch(
          sql,
          /page_path|civil_cases/,
          "linked agencies count whether or not they have a page, and the case's own location is not used",
        );
        return {
          rows: locationPathIds.map((location_path_id) => ({
            location_path_id,
          })),
        };
      }
      if (sql.includes("from public.site_civil_case_personnel")) {
        assert.deepEqual(parameters, ["case"]);
        if (sql.includes("public.agency agency")) {
          assert.match(sql, /page_type = 'agency'/);
          assert.match(sql, /entity_kind = 'Agency'/);
          return { rows: agencies };
        }
        assert.match(sql, /page_type = 'personnel'/);
        assert.match(sql, /entity_kind = 'Personnel'/);
        return { rows: officers };
      }
      throw new Error(`Unexpected civil case query: ${sql}`);
    },
  }));
}

test("a case with no published page_path row is not found", async (t) => {
  serveCase(t, { row: null });
  assert.equal(await loadCivilCaseDetail(casePath), null);
});

test("people and agencies keep their published paths or get null", async (t) => {
  serveCase(t, {
    officers: [
      { id: "b", first_name: "Pat", last_name: "Lee", title: null, path: null },
      {
        id: "a",
        first_name: "Sam",
        last_name: "Rivers",
        title: "Officer",
        path: "/personnel/sam-rivers/",
      },
    ],
    agencies: [
      { id: "z", name: "Zeta PD", city: "X", state: "TX", path: null },
      {
        id: "y",
        name: "Alpha PD",
        city: "X",
        state: "TX",
        path: "/tx/a/x/alpha/",
      },
    ],
  });
  const detail = await loadCivilCaseDetail(casePath);
  assert.deepEqual(
    detail.officers.map((officer) => [officer.last_name, officer.path]),
    [
      ["Lee", null],
      ["Rivers", "/personnel/sam-rivers/"],
    ],
  );
  assert.deepEqual(
    detail.agencies.map((agency) => [agency.name, agency.path]),
    [
      ["Alpha PD", "/tx/a/x/alpha/"],
      ["Zeta PD", null],
    ],
  );
  assert.equal(detail.civilCase.location_path, null);
  assert.equal(detail.civilCase.location_name, "Texas");
});

test("the case carries the location_path_id of every linked agency", async (t) => {
  serveCase(t, { locationPathIds: ["place-in-one-state", "place-in-another"] });
  const detail = await loadCivilCaseDetail(casePath);
  assert.deepEqual(detail.agencyLocationPathIds, [
    "place-in-one-state",
    "place-in-another",
  ]);
});

test("a case without claims_summary fails loudly", async (t) => {
  serveCase(t, { row: { ...caseRow, claims_summary: " " } });
  await assert.rejects(
    loadCivilCaseDetail(casePath),
    /missing required claims_summary/,
  );
});
