import assert from "node:assert/strict";
import test from "node:test";
import { Pool } from "pg";
import { requireWatchVideo } from "../src/lib/video.ts";

process.env.DATABASE_URL ||= "postgres://fixture:fixture@127.0.0.1:1/fixture";
const { loadReportDetail } = await import("../src/lib/report-detail.ts");

const reportPath = "/tx/area/place/reports/2025/01/02/stored-report-slug/";

const caseLink = {
  id: "case-relationship",
  review_id: "report",
  title: null,
  url: null,
  civil_case_id: "case",
  case_id: "case",
  case_title: "Current case title",
  case_path: "/civil-cases/current-case-slug/",
};
const externalLinks = [
  {
    id: "document-relationship",
    review_id: "report",
    title: "Source document",
    url: "https://example.org/document.pdf",
    civil_case_id: null,
    case_id: null,
    case_title: null,
    case_path: null,
  },
  {
    id: "video-relationship",
    review_id: "report",
    title: "Source video",
    url: "https://youtu.be/TKh6X74AEc0",
    civil_case_id: null,
    case_id: null,
    case_title: null,
    case_path: null,
  },
];

const reportRow = {
  id: "report",
  slug: "stored-report-slug",
  incident_date: "2025-01-02",
  page_path: reportPath,
  place_path: "/tx/area/place/",
  area_path: "/tx/area/",
  state_path: "/tx/",
  state_name: "Texas",
  area_name: "Area",
  place_name: "Place",
  year: "2025",
  month: "01",
  day: "02",
};

const officerRow = {
  review_personnel_id: "review-personnel",
  personnel_id: "personnel",
  first_name: "Sam",
  last_name: "Rivers",
  suffix: null,
  assignment_title: "Officer",
  agency_id: "agency",
  agency_name: "Place Police Department",
  badge_number: null,
  personnel_path: "/personnel/stored-personnel-slug/",
  agency_path: "/tx/area/place/agency/",
};

const allPublished = [
  { path: "/tx/", page_type: "location" },
  { path: "/tx/area/", page_type: "location" },
  { path: "/tx/area/place/", page_type: "location" },
  { path: "/tx/area/place/reports/", page_type: "topic" },
  { path: "/tx/area/place/reports/2025/", page_type: "report_archive" },
  { path: "/tx/area/place/reports/2025/01/", page_type: "report_archive" },
  { path: "/tx/area/place/reports/2025/01/02/", page_type: "report_archive" },
];

function serveReport(
  t,
  links,
  {
    report = reportRow,
    officers = [officerRow],
    published = allPublished,
    seen = [],
  } = {},
) {
  t.mock.method(Pool.prototype, "connect", async () => ({
    release() {},
    async query(sql, parameters) {
      seen.push(sql);
      assert.doesNotMatch(sql, /build_page_payload/);
      for (const join of sql.matchAll(/join public\.page_path (\w+)/g)) {
        assert.match(
          sql,
          new RegExp(`${join[1]}\\.status = 'published'`),
          "every page_path join must require a published row",
        );
      }
      if (sql.includes("from public.site_report_page")) {
        assert.deepEqual(parameters, [reportPath]);
        assert.match(sql, /page_type = 'report'/);
        assert.match(sql, /entity_kind = 'Review'/);
        return { rows: report ? [report] : [] };
      }
      if (sql.includes("from public.site_report_personnel")) {
        assert.deepEqual(parameters, ["report"]);
        assert.match(sql, /page_type = 'personnel'/);
        assert.match(sql, /entity_kind = 'Personnel'/);
        assert.match(sql, /page_type = 'agency'/);
        assert.match(sql, /entity_kind = 'Agency'/);
        return { rows: officers };
      }
      if (sql.includes("from public.review_links")) {
        assert.deepEqual(parameters, ["report"]);
        assert.match(sql, /left join public\.civil_cases\s+\w+/i);
        assert.match(sql, /page_type = 'civil_case'/);
        assert.match(sql, /entity_kind = 'CivilCase'/);
        return { rows: links };
      }
      if (sql.includes("from public.page_path")) {
        assert.match(sql, /status = 'published'/);
        return { rows: published };
      }
      throw new Error(`Unexpected report query: ${sql}`);
    },
  }));
}

test("report case relationships use the currently joined case title and its published path", async (t) => {
  const links = [{ ...caseLink }];
  serveReport(t, links);
  const original = await loadReportDetail(reportPath);
  assert.deepEqual(original.relatedCases, [
    {
      id: "case-relationship",
      title: "Current case title",
      path: "/civil-cases/current-case-slug/",
    },
  ]);
  links[0].case_title = "Updated case title";
  links[0].case_path = "/civil-cases/updated-case-slug/";
  const updated = await loadReportDetail(reportPath);
  assert.deepEqual(updated.relatedCases, [
    {
      id: "case-relationship",
      title: "Updated case title",
      path: "/civil-cases/updated-case-slug/",
    },
  ]);
  assert.deepEqual(updated.evidenceLinks, []);
});

test("a report's case link is text when the case is not published", async (t) => {
  serveReport(t, [{ ...caseLink, case_path: null }]);
  const detail = await loadReportDetail(reportPath);
  assert.deepEqual(detail.relatedCases, [
    { id: "case-relationship", title: "Current case title", path: null },
  ]);
});

test("case relationships stay out of external evidence and video watch identity", async (t) => {
  serveReport(t, [caseLink, ...externalLinks]);
  const detail = await loadReportDetail(reportPath);
  assert.deepEqual(detail.evidenceLinks, [
    {
      id: "document-relationship",
      title: "Source document",
      url: "https://example.org/document.pdf",
    },
    {
      id: "video-relationship",
      title: "Source video",
      url: "https://youtu.be/TKh6X74AEc0",
    },
  ]);
  assert.equal(
    requireWatchVideo(detail.evidenceLinks, "video-relationship").url,
    "https://youtu.be/TKh6X74AEc0",
  );
  assert.throws(
    () => requireWatchVideo(detail.evidenceLinks, "case-relationship"),
    /not found/,
  );
});

test("case relationships fail loudly for missing required case or link data", async (t) => {
  const links = [{ ...caseLink }];
  serveReport(t, links);
  for (const field of ["id", "case_id", "case_title"]) {
    for (const missing of [null, " "]) {
      links[0] = { ...caseLink, [field]: missing };
      await assert.rejects(
        loadReportDetail(reportPath),
        /Missing .*(?:review_links|civil case)/,
      );
    }
  }
});

test("a report is loaded by its published page_path row and keeps that path", async (t) => {
  serveReport(t, []);
  const detail = await loadReportDetail(reportPath);
  assert.equal(detail.canonicalPath, reportPath);
});

test("a report with no published page_path row is not found", async (t) => {
  serveReport(t, [], { report: null });
  assert.equal(await loadReportDetail(reportPath), null);
});

test("an officer and agency without published pages are text", async (t) => {
  serveReport(t, [], {
    officers: [
      officerRow,
      {
        ...officerRow,
        review_personnel_id: "second",
        personnel_id: "second-person",
        first_name: "Pat",
        last_name: "Lee",
        personnel_path: null,
        agency_path: null,
      },
    ],
  });
  const detail = await loadReportDetail(reportPath);
  const reached = detail.officers.find((entry) => entry.lastName === "Rivers");
  const unreached = detail.officers.find((entry) => entry.lastName === "Lee");
  assert.equal(reached.personnelPath, "/personnel/stored-personnel-slug/");
  assert.equal(reached.agencyPath, "/tx/area/place/agency/");
  assert.equal(unreached.personnelPath, null);
  assert.equal(unreached.agencyPath, null);
  assert.equal(unreached.agencyName, "Place Police Department");
});

test("a report with no officers fails loudly", async (t) => {
  serveReport(t, [], { officers: [] });
  await assert.rejects(
    loadReportDetail(reportPath),
    /has no review_personnel records/,
  );
});

test("a place with no page_path row keeps its stored path and shows as text", async (t) => {
  serveReport(t, [], {
    published: allPublished.filter(
      (row) =>
        row.path !== "/tx/area/place/" &&
        row.path !== "/tx/area/place/reports/",
    ),
  });
  const detail = await loadReportDetail(reportPath);
  assert.equal(detail.canonicalPath, reportPath);
  assert.deepEqual(
    detail.breadcrumbs.map((crumb) => [crumb.label, crumb.href]),
    [
      ["Texas", "/tx/"],
      ["Area", "/tx/area/"],
      ["Place", null],
      ["Reports", null],
      ["2025", "/tx/area/place/reports/2025/"],
      ["01", "/tx/area/place/reports/2025/01/"],
      ["02", "/tx/area/place/reports/2025/01/02/"],
    ],
  );
});

test("report breadcrumbs link the stored parent paths when published", async (t) => {
  serveReport(t, []);
  const detail = await loadReportDetail(reportPath);
  assert.equal(detail.breadcrumbs[0].href, "/tx/");
  assert.equal(detail.breadcrumbs[1].href, "/tx/area/");
  assert.equal(detail.breadcrumbs[2].href, "/tx/area/place/");
});

test("an incomplete report location path fails loudly", async (t) => {
  for (const field of ["state_path", "area_path"]) {
    serveReport(t, [], { report: { ...reportRow, [field]: null } });
    await assert.rejects(
      loadReportDetail(reportPath),
      new RegExp(`missing ${field}`),
    );
    t.mock.restoreAll();
  }
});
