import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "astro";

const root = fileURLToPath(new URL("../", import.meta.url));

const agencyData = `{
  agencyName: "Example Police Department",
  agencyPath: "/example/agency/",
  administrativeArea: "Example County",
  administrativeAreaPath: "/example-state/example-county/",
  categoryLabel: "Example State",
  categoryPath: "/example-state/",
  locationPathId: "fixture-location",
  placeLabel: "Example Place",
  placePath: "/example/place/",
}`;

const pages = {
  "agency-civil-cases": `---
import AgencyCivilCasesPage from "#src/components/AgencyCivilCasesPage.astro";
const rows = [
  { id: "a", slug: "a", title: "Reached Case", caseUrl: "/civil-cases/a/", personnel: [], personnelNames: [] },
  { id: "b", slug: "b", title: "Unreached Case", caseUrl: null, personnel: [], personnelNames: [] },
];
const otherJobRows = [
  {
    id: "c", slug: "c", title: "Reached Other Job Case", cause_number: null,
    filed_date: "2020-01-01", date_terminated: null, court: null, outcome: null,
    caseUrl: "/civil-cases/c/",
    staff: [
      {
        id: "p-1", name: "Reached Staffer", href: "/personnel/reached-staffer/",
        caseAgencies: [{ id: "x-1", name: "Reached Other Agency", href: "/example/place/reached-other-agency/" }],
      },
      {
        id: "p-2", name: "Unreached Staffer", href: null,
        caseAgencies: [{ id: "x-2", name: "Unreached Other Agency", href: null }],
      },
    ],
  },
  {
    id: "d", slug: "d", title: "Unreached Other Job Case", cause_number: null,
    filed_date: "2019-01-01", date_terminated: null, court: null, outcome: null,
    caseUrl: null,
    staff: [{ id: "p-1", name: "Reached Staffer", href: "/personnel/reached-staffer/", caseAgencies: [{ id: "x-1", name: "Reached Other Agency", href: "/example/place/reached-other-agency/" }] }],
  },
];
---
<AgencyCivilCasesPage currentPage={1} data={${agencyData}} rows={rows} otherJobRows={otherJobRows} />
`,
  "agency-reports": `---
import AgencyReportsPage from "#src/components/AgencyReportsPage.astro";
const reached = { title: "Reached Report", url: "/example/report/" };
const unreached = { title: "Unreached Report", url: null };
---
<AgencyReportsPage currentPage={1} lastPage={1} pageReports={[reached, unreached]} data={{ ...${agencyData}, reportedReports: [reached, unreached] }} />
`,
  "agency-roster": `---
import AgencyPersonnelList from "#src/components/AgencyPersonnelList.astro";
const employees = [
  {
    entry: { title: "Officer", start_date: "2010-01-01", end_date: "2012-01-01" },
    assignments: [
      { title: "Officer", start_date: "2010-01-01", end_date: "2012-01-01" },
      { title: "Sergeant", start_date: "2014-01-01", end_date: null },
    ],
    officer: { first_name: "Sam", last_name: "Rivers", path: "/personnel/sam-rivers/" },
    reportCount: 0,
    adverseActionCount: 0,
  },
  {
    entry: { title: "Clerk", start_date: "2015-01-01", end_date: null },
    assignments: [{ title: "Clerk", start_date: "2015-01-01", end_date: null }],
    officer: { first_name: "Pat", last_name: "Lee", path: null },
    reportCount: 0,
    adverseActionCount: 0,
  },
];
---
<AgencyPersonnelList employees={employees} counts={{ personnel: 2, currentPersonnel: 1, formerPersonnel: 1, uncertainPersonnel: 0 }} />
`,
  "personnel-assignments": `---
import PersonnelAssignments from "#src/components/PersonnelAssignments.astro";
const assignmentHistory = [
  {
    id: "ap-1",
    title: "Officer",
    start_date: "2010-01-01",
    end_date: "2012-01-01",
    labels: [],
    agency: { id: "a-1", name: "Reached Agency", page_path: "/example/place/reached-agency/" },
  },
  {
    id: "ap-2",
    title: "Sergeant",
    start_date: "2014-01-01",
    end_date: null,
    labels: [],
    agency: { id: "a-2", name: "Unreached Agency", page_path: null },
  },
];
---
<PersonnelAssignments annotations={[]} assignmentHistory={assignmentHistory} licensing={{ licenses: [] }} />
`,
  "coverage-people": `---
import CoverageLinks from "#src/components/CoverageLinks.astro";
const links = [
  {
    id: "c-1",
    url: "https://example.com/story",
    title: "Story",
    officers: [
      { path: "/personnel/reached-person/", first_name: "Sam", last_name: "Rivers", namespace: "n", sourceId: "1" },
      { path: null, first_name: "Pat", last_name: "Lee", namespace: "n", sourceId: "2" },
    ],
  },
];
---
<CoverageLinks links={links} />
`,
  "report-people": `---
import ReportPeople from "#src/components/ReportPeople.astro";
const officers = [
  { firstName: "Sam", lastName: "Rivers", suffix: null, title: "Officer", badge: null, personnelPath: "/personnel/reached-person/", agencyName: "Reached Agency", agencyPath: "/example/place/reached-agency/" },
  { firstName: "Pat", lastName: "Lee", suffix: null, title: null, badge: null, personnelPath: null, agencyName: "Unreached Agency", agencyPath: null },
];
const relatedCases = [
  { id: "1", title: "Reached Case", path: "/civil-cases/reached/" },
  { id: "2", title: "Unreached Case", path: null },
];
---
<ReportPeople officers={officers} relatedCases={relatedCases} />
`,
  "authority-action-details": `---
import LicensingAuthorityRecords from "#src/components/LicensingAuthorityRecords.astro";
const base = { licenseTypes: ["Peace Officer"], actionDate: null, endDate: null, caseNumber: "PB 00-000", documentUrl: null, allegation: null, violation: null, finding: null, chiefAction: null, sanction: null, action: "Revoked" };
const actionDetails = [
  { ...base, id: "o1", personnelName: "Sam Rivers", personnelPath: "/personnel/reached-person/" },
  { ...base, id: "o2", personnelName: "Pat Lee", personnelPath: null },
];
---
<LicensingAuthorityRecords licenses={[]} actions={[]} actionDetails={actionDetails} />
`,
  "personnel-license-cards": `---
import PersonnelLicenseCards from "#src/components/PersonnelLicenseCards.astro";
const base = { licenseType: "Peace Officer", status: null, firstAwarded: null };
const licenses = [
  { ...base, id: "l1", authority: { id: "a1", name: "Reached Board", abbreviation: null, website: null, href: "/example/licensing-authority/" } },
  { ...base, id: "l2", authority: { id: "a2", name: "Unreached Board", abbreviation: null, website: null, href: null } },
];
---
<PersonnelLicenseCards licenses={licenses} />
`,
  "arrest-profiles": `---
import PersonnelArrestProfiles from "#src/components/PersonnelArrestProfiles.astro";
const base = {
  coverage: { source: "Source", firstMonth: "2020-01", lastMonth: "2020-02", totalArrests: 1, chargeRows: 1, distinctChargeRecords: 1, arrestsWithoutBeat: 0, arrestsWithoutIncomeBand: 0 },
  breakdowns: { by_year: { "2020": 1 }, by_month: {}, by_iso_week: {}, by_day_of_week: {} },
  incomeRows: [],
};
const profiles = [
  { ...base, id: "p1", assignmentId: "p1", agency: { name: "Reached Agency", href: "/example/place/reached-agency/" } },
  { ...base, id: "p2", assignmentId: "p2", agency: { name: "Unreached Agency", href: null } },
];
---
<PersonnelArrestProfiles profiles={profiles} />
`,
  "case-parties": `---
import CivilCaseParties from "#src/components/CivilCaseParties.astro";
const officers = [
  { id: "p1", first_name: "Sam", last_name: "Rivers", title: "Officer", path: "/personnel/reached-person/" },
  { id: "p2", first_name: "Pat", last_name: "Lee", title: null, path: null },
];
const agencies = [
  { id: "a1", name: "Reached Agency", city: "Place", state: "TX", path: "/example/place/reached-agency/" },
  { id: "a2", name: "Unreached Agency", city: "Place", state: "TX", path: null },
];
---
<CivilCaseParties officers={officers} agencies={agencies} />
`,
};

test("unreached related rows render as text and rosters list one entry per person", async () => {
  await mkdir(path.join(root, ".cache"), { recursive: true });
  const fixture = await mkdtemp(path.join(root, ".cache/agency-rows-"));
  try {
    for (const [name, source] of Object.entries(pages)) {
      await mkdir(path.join(fixture, "src/pages", name), { recursive: true });
      await writeFile(
        path.join(fixture, "src/pages", name, "index.astro"),
        source,
      );
    }
    await build({
      root: fixture,
      configFile: false,
      site: "https://www.policeconduct.org",
      build: { inlineStylesheets: "never" },
      vite: {
        resolve: {
          alias: {
            "#src/lib/data/page-identity.js": path.join(
              root,
              "scripts/page-identity-fixture.mjs",
            ),
            "#src/lib/data/search-states.js": path.join(
              root,
              "scripts/search-states-fixture.mjs",
            ),
            "#src": path.join(root, "src"),
          },
        },
      },
    });
    const html = async (name) =>
      readFile(path.join(fixture, "dist", name, "index.html"), "utf8");

    const cases = await html("agency-civil-cases");
    assert.match(
      cases,
      /<a [^>]*href="\/civil-cases\/a\/"[^>]*>\s*Reached Case\s*<\/a>/,
    );
    assert.match(cases, /Unreached Case/);
    // The agency's location id becomes one search state filter value.
    assert.equal(
      cases.match(/data-pagefind-filter="state:Example State"/g)?.length,
      1,
    );
    assert.doesNotMatch(cases, /<a [^>]*>\s*Unreached Case\s*<\/a>/);
    for (const [href, name] of [
      ["/civil-cases/c/", "Reached Other Job Case"],
      ["/personnel/reached-staffer/", "Reached Staffer"],
      ["/example/place/reached-other-agency/", "Reached Other Agency"],
    ]) {
      assert.match(
        cases,
        new RegExp(`<a [^>]*href="${href}"[^>]*>\\s*${name}\\s*</a>`),
      );
    }
    for (const name of [
      "Unreached Other Job Case",
      "Unreached Staffer",
      "Unreached Other Agency",
    ]) {
      assert.match(cases, new RegExp(name));
      assert.doesNotMatch(cases, new RegExp(`<a [^>]*>\\s*${name}\\s*</a>`));
    }

    const reports = await html("agency-reports");
    assert.match(
      reports,
      /<a [^>]*href="\/example\/report\/"[^>]*>[\s\S]*?Reached Report[\s\S]*?<\/a>/,
    );
    assert.match(reports, /Unreached Report/);
    assert.doesNotMatch(
      reports,
      /<a [^>]*>(?:(?!<\/a>)[\s\S])*Unreached Report/,
    );

    const roster = await html("agency-roster");
    assert.equal(roster.match(/<li\b[^>]*data-roster-item/g)?.length, 2);
    assert.match(roster, /Officer · 2010–2012/);
    assert.match(roster, /Sergeant · from 2014/);
    assert.match(roster, /<span[^>]*roster-name--inert[^>]*>\s*Lee, Pat/);

    const history = await html("personnel-assignments");
    assert.match(
      history,
      /<a [^>]*href="\/example\/place\/reached-agency\/"[^>]*>\s*Reached Agency\s*<\/a>/,
    );
    assert.match(history, /<th[^>]*>\s*Unreached Agency\s*<\/th>/);
    assert.doesNotMatch(history, /<a [^>]*>\s*Unreached Agency\s*<\/a>/);

    const coverage = await html("coverage-people");
    assert.match(
      coverage,
      /<a [^>]*href="\/personnel\/reached-person\/"[^>]*>\s*Sam Rivers\s*<\/a>/,
    );
    assert.match(coverage, /<span [^>]*>\s*Pat Lee\s*<\/span>/);
    assert.doesNotMatch(coverage, /<a [^>]*>\s*Pat Lee\s*<\/a>/);

    const authority = await html("authority-action-details");
    assert.match(
      authority,
      /<a [^>]*href="\/personnel\/reached-person\/"[^>]*>\s*Sam Rivers\s*<\/a>/,
    );
    assert.match(authority, /<h3[^>]*>\s*Pat Lee\s*<\/h3>/);
    assert.doesNotMatch(authority, /<a [^>]*>\s*Pat Lee\s*<\/a>/);

    const licenseCards = await html("personnel-license-cards");
    assert.match(
      licenseCards,
      /<a [^>]*href="\/example\/licensing-authority\/"[^>]*>\s*Reached Board\s*<\/a>/,
    );
    assert.match(licenseCards, /<dd[^>]*>\s*Unreached Board\s*<\/dd>/);
    assert.doesNotMatch(licenseCards, /<a [^>]*>\s*Unreached Board\s*<\/a>/);

    const reportPeople = await html("report-people");
    assert.match(
      reportPeople,
      /<a [^>]*href="\/personnel\/reached-person\/"[^>]*>\s*Sam Rivers\s*<\/a>/,
    );
    assert.match(
      reportPeople,
      /<a [^>]*href="\/example\/place\/reached-agency\/"[^>]*>\s*Reached Agency\s*<\/a>/,
    );
    assert.match(reportPeople, /<span>\s*Pat Lee\s*<\/span>/);
    assert.match(reportPeople, /<span>\s*Unreached Agency\s*<\/span>/);
    assert.doesNotMatch(reportPeople, /<a [^>]*>\s*Pat Lee\s*<\/a>/);
    assert.doesNotMatch(reportPeople, /<a [^>]*>\s*Unreached Agency\s*<\/a>/);
    assert.match(
      reportPeople,
      /<a [^>]*href="\/civil-cases\/reached\/"[^>]*>\s*Reached Case\s*<\/a>/,
    );
    assert.match(reportPeople, /<span>\s*Unreached Case\s*<\/span>/);
    assert.doesNotMatch(reportPeople, /<a [^>]*>\s*Unreached Case\s*<\/a>/);

    const parties = await html("case-parties");
    assert.match(
      parties,
      /<a [^>]*href="\/personnel\/reached-person\/"[^>]*>\s*Sam Rivers\s*<\/a>/,
    );
    assert.match(parties, /<span>\s*Pat Lee\s*<\/span>/);
    assert.doesNotMatch(parties, /<a [^>]*>\s*Pat Lee\s*<\/a>/);
    assert.match(
      parties,
      /<a [^>]*href="\/example\/place\/reached-agency\/"[^>]*>\s*Reached Agency\s*<\/a>/,
    );
    assert.match(parties, /<span>\s*Unreached Agency\s*<\/span>/);
    assert.doesNotMatch(parties, /<a [^>]*>\s*Unreached Agency\s*<\/a>/);

    const arrests = await html("arrest-profiles");
    assert.match(
      arrests,
      /<h3[^>]*>\s*<a [^>]*href="\/example\/place\/reached-agency\/"[^>]*>\s*Reached Agency\s*<\/a>/,
    );
    assert.match(arrests, /<h3[^>]*>\s*Unreached Agency\s*<\/h3>/);
    assert.doesNotMatch(arrests, /<a [^>]*>\s*Unreached Agency\s*<\/a>/);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

// A federal agency's personnel/, civil-cases/ and reports/ cards link only to
// the topic pages that have a published page_path row (topicPaths); the
// others show their count as text.
const federalAgencyPage = `---
import CivicAgencyHierarchyPage from "#src/components/CivicAgencyHierarchyPage.astro";
import { buildFederalAgencyDetailIndexModel } from "#src/lib/data/federal-agencies.js";
const federalAgency = {
  branchCount: 0, branches: [], civilCaseCount: 0, civilCaseIds: [],
  currentPersonnelCount: 1, id: "fa-1", name: "Example Federal Agency",
  path: "/federal/example/", personnelCount: 3, reportCount: 0,
  slug: "example", topicPaths: { personnel: "/federal/example/personnel/" },
};
---
<CivicAgencyHierarchyPage model={buildFederalAgencyDetailIndexModel(federalAgency)} site={Astro.site} />
`;

test("federal agency topic cards link only to published topic pages", async () => {
  process.env.DATABASE_URL ||= "postgres://fixture:fixture@127.0.0.1:1/fixture";
  await mkdir(path.join(root, ".cache"), { recursive: true });
  const fixture = await mkdtemp(path.join(root, ".cache/federal-topics-"));
  try {
    await mkdir(path.join(fixture, "src/pages/federal-agency"), {
      recursive: true,
    });
    await writeFile(
      path.join(fixture, "src/pages/federal-agency/index.astro"),
      federalAgencyPage,
    );
    await build({
      root: fixture,
      configFile: false,
      site: "https://www.policeconduct.org",
      build: { inlineStylesheets: "never" },
      vite: {
        resolve: {
          alias: {
            "#src/lib/data/page-identity.js": path.join(
              root,
              "scripts/page-identity-fixture.mjs",
            ),
            "#src/lib/data/search-states.js": path.join(
              root,
              "scripts/search-states-fixture.mjs",
            ),
            "#src": path.join(root, "src"),
          },
        },
      },
    });
    const html = await readFile(
      path.join(fixture, "dist/federal-agency/index.html"),
      "utf8",
    );
    assert.match(html, /<a [^>]*href="\/federal\/example\/personnel\/"/);
    assert.doesNotMatch(html, /href="\/federal\/example\/civil-cases\/"/);
    assert.doesNotMatch(html, /href="\/federal\/example\/reports\/"/);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
