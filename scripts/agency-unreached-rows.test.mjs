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
---
<AgencyCivilCasesPage currentPage={1} data={${agencyData}} rows={rows} />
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
    disciplineCount: 0,
    personnelDisciplineCount: 0,
  },
  {
    entry: { title: "Clerk", start_date: "2015-01-01", end_date: null },
    assignments: [{ title: "Clerk", start_date: "2015-01-01", end_date: null }],
    officer: { first_name: "Pat", last_name: "Lee", path: null },
    reportCount: 0,
    disciplineCount: 0,
    personnelDisciplineCount: 0,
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
    agency: { id: "a-1", name: "Reached Agency", page_path: "/example/place/reached-agency/" },
  },
  {
    id: "ap-2",
    title: "Sergeant",
    start_date: "2014-01-01",
    end_date: null,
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
      vite: { resolve: { alias: { "#src": path.join(root, "src") } } },
    });
    const html = async (name) =>
      readFile(path.join(fixture, "dist", name, "index.html"), "utf8");

    const cases = await html("agency-civil-cases");
    assert.match(
      cases,
      /<a [^>]*href="\/civil-cases\/a\/"[^>]*>\s*Reached Case\s*<\/a>/,
    );
    assert.match(cases, /Unreached Case/);
    assert.doesNotMatch(cases, /<a [^>]*>\s*Unreached Case\s*<\/a>/);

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
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
