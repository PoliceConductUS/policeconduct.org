import { promises as fs } from "node:fs";
import path from "node:path";
import { withDb } from "../src/lib/db.js";

// Checks the built site's search index scope:
// - no page about a person is indexed;
// - every indexed page under a state has a search state filter value;
// - every indexed civil-case page whose case is linked to an agency in a state
//   has a search state filter value.
// URLs are read only to find the pages to inspect. Which paths are states and
// which cases are linked to an agency in a state come from the database.
const distDir = path.resolve(process.argv[2] || "dist");

const INDEXED = /<main\b[^>]*\sdata-pagefind-body/;
const STATE_FILTER = /\sdata-pagefind-filter="state:[^"]+"/;
const PERSONNEL_FORMS = new Set(["new", "suggest-edit"]);

const relative = (file) =>
  path.relative(process.cwd(), file).replaceAll(path.sep, "/");

const exists = async (target) =>
  fs.access(target).then(
    () => true,
    () => false,
  );

const htmlFilesUnder = async (dir) => {
  const files = [];
  const dirs = [dir];
  while (dirs.length > 0) {
    const current = dirs.pop();
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const target = path.join(current, entry.name);
      if (entry.isDirectory()) dirs.push(target);
      else if (entry.name.endsWith(".html")) files.push(target);
    }
  }
  return files;
};

const filesMatching = async (files, test) => {
  const matches = [];
  for (const file of files) {
    if (test(await fs.readFile(file, "utf8"))) matches.push(file);
  }
  return matches;
};

if (!(await exists(distDir))) {
  throw new Error(`Generated site directory not found: ${distDir}`);
}

const failures = [];

// Pages about people: /personnel/ and everything under /personnel/<slug>/.
const personnelDir = path.join(distDir, "personnel");
const personnelFiles = [];
if (await exists(personnelDir)) {
  const personnelIndex = path.join(personnelDir, "index.html");
  if (await exists(personnelIndex)) personnelFiles.push(personnelIndex);
  for (const entry of await fs.readdir(personnelDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || PERSONNEL_FORMS.has(entry.name)) continue;
    personnelFiles.push(
      ...(await htmlFilesUnder(path.join(personnelDir, entry.name))),
    );
  }
}
for (const file of await filesMatching(personnelFiles, (html) =>
  INDEXED.test(html),
)) {
  failures.push(`${relative(file)}: a page about a person is indexed`);
}

const { statePaths, casePaths } = await withDb(async (client) => ({
  statePaths: (
    await client.query(
      "select path from public.location_path where level = 'state' order by path",
    )
  ).rows.map((row) => row.path),
  casePaths: (
    await client.query(
      `select distinct page.path
         from public.page_path page
         join public.civil_case_personnel link
           on link.civil_case_id = page.entity_id
         join public.agency_personnel assignment
           on assignment.id = link.agency_personnel_id
         join public.agency agency on agency.id = assignment.agency_id
         join public.site_location_ancestor ancestor
           on ancestor.location_path_id = agency.location_path_id
          and ancestor.ancestor_level = 'state'
        where page.page_type = 'civil_case'
          and page.entity_kind = 'CivilCase'
          and page.status = 'published'
        order by page.path`,
    )
  ).rows.map((row) => row.path),
}));

const missingStateFilter = (html) =>
  INDEXED.test(html) && !STATE_FILTER.test(html);

let statePageCount = 0;
for (const statePath of statePaths) {
  const stateDir = path.join(distDir, statePath);
  if (!(await exists(stateDir))) continue;
  const files = await htmlFilesUnder(stateDir);
  statePageCount += files.length;
  for (const file of await filesMatching(files, missingStateFilter)) {
    failures.push(
      `${relative(file)}: an indexed page under ${statePath} has no search state filter value`,
    );
  }
}

let casePageCount = 0;
for (const casePath of casePaths) {
  const caseDir = path.join(distDir, casePath);
  if (!(await exists(caseDir))) continue;
  const files = await htmlFilesUnder(caseDir);
  casePageCount += files.length;
  for (const file of await filesMatching(files, missingStateFilter)) {
    failures.push(
      `${relative(file)}: an indexed civil-case page linked to an agency in a state has no search state filter value`,
    );
  }
}

if (failures.length > 0) {
  console.error(`Search filter validation failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `Search filters valid: ${personnelFiles.length} pages about people are not indexed; ${statePageCount} pages under ${statePaths.length} states and ${casePageCount} civil-case pages checked.`,
  );
}
