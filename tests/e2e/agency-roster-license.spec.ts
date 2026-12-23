import { expect, test } from "./page-fixture";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { transform } from "@astrojs/compiler-rs";
import dotenv from "dotenv";
import { Client } from "pg";
import { experimental_AstroContainer } from "astro/container";
import ts from "typescript";

let loadAgencyDetail: typeof import("../../src/lib/data/agency-detail").loadAgencyDetail;
let rosterLicense: typeof import("../../src/lib/data/agency-detail").rosterLicense;
let client: Client;

test.beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  dotenv.config({ path: ".env", override: true, quiet: true });
  if (databaseUrl !== undefined) process.env.DATABASE_URL = databaseUrl;
  ({ loadAgencyDetail, rosterLicense } =
    await import("../../src/lib/data/agency-detail"));
  client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  // This file only reads the database.
  await client.query("set default_transaction_read_only = on");
});

test.afterAll(async () => {
  await client.end();
});

const renderComponent = async (
  name: string,
  props: Record<string, unknown>,
) => {
  const source = await readFile(
    new URL(`../../src/components/${name}.astro`, import.meta.url),
    "utf8",
  );
  const compiled = transform(
    source.replace(/^import "#src\/styles\/civic-ledger.css";$/m, ""),
    {
      internalURL: import.meta.resolve("astro/compiler-runtime"),
      resultScopedSlot: true,
      resolvePath: (specifier) => specifier,
    },
  );
  const code = ts.transpile(
    compiled.code.replace(/^import "<stdin>\?astro&type=style[^"\n]*";$/gm, ""),
    { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
  );
  // The compiled module imports #src paths, which resolve only inside the
  // repository, so it is written under the git-ignored .cache folder.
  const cache = fileURLToPath(new URL("../../.cache/", import.meta.url));
  await mkdir(cache, { recursive: true });
  const directory = await mkdtemp(
    join(cache, "agency-roster-license-fixture-"),
  );
  try {
    const path = join(directory, "component.mjs");
    await writeFile(path, code);
    const { default: component } = await import(pathToFileURL(path).href);
    const container = await experimental_AstroContainer.create({
      resolve: async (id) => {
        const index = Number(
          new URL(id, "https://fixture.test").searchParams.get("index"),
        );
        const script = compiled.scripts[index];
        if (
          !id.includes("type=script") ||
          script?.type !== "inline" ||
          typeof script.code !== "string"
        ) {
          throw new Error(`Unexpected fixture asset: ${id}`);
        }
        return `data:text/javascript,${encodeURIComponent(ts.transpile(script.code, { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext }))}`;
      },
    });
    return `<style>${compiled.css.join("\n")}</style>${await container.renderToString(component, { props })}`;
  } finally {
    await rm(directory, { recursive: true });
  }
};

const counts = {
  personnel: 2,
  currentPersonnel: 1,
  formerPersonnel: 1,
  uncertainPersonnel: 0,
};

test("a roster row shows the type and status of the license linked to its assignment", async ({
  page,
}) => {
  // A roster row, on a published agency personnel page, whose assignment
  // links a license that has a stored status. The smallest such roster keeps
  // the page load short.
  const {
    rows: [row],
  } = await client.query<{
    agency_id: string;
    agency_personnel_id: string;
    roster_path: string;
    personnel_path: string;
    license_type: string;
    license_status: string;
  }>(`
    select sa.agency_id, sa.agency_personnel_id,
      topic.path as roster_path, person.path as personnel_path,
      al.name as license_type, l.status as license_status
    from public.site_assignment sa
    join public.agency_personnel ap on ap.id = sa.agency_personnel_id
    join public.license l on l.id = ap.license_id
    join public.authority_license al on al.id = l.authority_license_id
    join public.site_agency_page agency on agency.agency_id = sa.agency_id
    join public.page_path topic
      on topic.page_type = 'topic'
     and topic.entity_kind = 'Agency'
     and topic.entity_id = sa.agency_id
     and topic.path = agency.path || 'personnel/'
     and topic.status = 'published'
    join public.page_path person
      on person.page_type = 'personnel'
     and person.entity_kind = 'Personnel'
     and person.entity_id = sa.personnel_id
     and person.status = 'published'
    where l.status is not null
    order by agency.personnel_count, sa.agency_id, sa.agency_personnel_id
    limit 1
  `);
  expect(row).toBeTruthy();

  const detail = await loadAgencyDetail(row.agency_id);
  const assignment = detail.employees
    .flatMap((employee) => employee.assignments)
    .find((entry) => entry.id === row.agency_personnel_id);
  expect(assignment?.license).toEqual({
    licenseType: row.license_type,
    status: row.license_status,
  });

  await page.goto(row.roster_path);
  const item = page.locator("[data-roster-item]", {
    has: page.locator(`a.roster-name[href="${row.personnel_path}"]`),
  });
  await expect(item).toHaveCount(1);
  await expect(item.locator(".roster-meta").first()).toContainText(
    `${row.license_type} · ${row.license_status}`,
  );
});

test("a roster row with no license link has no license, even when the person holds other licenses", async () => {
  // An assignment with a null license_id whose person holds a license.
  const {
    rows: [row],
  } = await client.query<{ agency_id: string; agency_personnel_id: string }>(`
    select sa.agency_id, sa.agency_personnel_id
    from public.site_assignment sa
    join public.agency_personnel ap on ap.id = sa.agency_personnel_id
    join public.site_agency_page agency on agency.agency_id = sa.agency_id
    where ap.license_id is null
      and exists (
        select 1 from public.license l
        where l.personnel_id = sa.personnel_id)
    order by agency.personnel_count, sa.agency_id, sa.agency_personnel_id
    limit 1
  `);
  expect(row).toBeTruthy();

  const detail = await loadAgencyDetail(row.agency_id);
  const assignment = detail.employees
    .flatMap((employee) => employee.assignments)
    .find((entry) => entry.id === row.agency_personnel_id);
  expect(assignment).toBeTruthy();
  expect(assignment?.license).toBeNull();
});

test("the roster context line shows the stored license type and status, and nothing for an assignment without a license", async ({
  page,
}) => {
  await page.setContent(
    await renderComponent("AgencyPersonnelList", {
      counts,
      employees: [
        {
          assignments: [
            {
              title: "Fixture Sergeant",
              start_date: "2020-01-02",
              end_date: "2022-03-04",
              license: {
                licenseType: "fixture PEACE officer",
                status: "aCtive - Fixture",
              },
            },
            {
              title: "Fixture Deputy",
              start_date: "2018-01-02",
              end_date: null,
              license: { licenseType: "Fixture Jailer", status: null },
            },
          ],
          officer: {
            first_name: "Jane",
            last_name: "Doe",
            path: "/personnel/jane-doe/",
          },
          adverseActionCount: 0,
        },
        {
          assignments: [
            {
              title: "Fixture Officer",
              start_date: "2021-01-02",
              end_date: null,
              license: null,
            },
          ],
          officer: {
            first_name: "Alex",
            last_name: "Roe",
            path: "/personnel/alex-roe/",
          },
          adverseActionCount: 0,
        },
      ],
    }),
  );
  const items = page.locator("[data-roster-item]");
  await expect(items.nth(0).locator(".roster-meta")).toHaveText([
    "Fixture Sergeant · 2020–2022 · fixture PEACE officer · aCtive - Fixture",
    "Fixture Deputy · from 2018 · Fixture Jailer",
  ]);
  await expect(items.nth(1).locator(".roster-meta")).toHaveText([
    "Fixture Officer · from 2021",
  ]);
});

test("an assignment that points at a missing license fails and names the assignment", () => {
  expect(
    rosterLicense({
      id: "fixture-assignment",
      license_id: null,
      license_row_id: null,
      license_type: null,
      license_status: null,
    }),
  ).toBeNull();
  expect(() =>
    rosterLicense({
      id: "fixture-assignment",
      license_id: "fixture-missing-license",
      license_row_id: null,
      license_type: null,
      license_status: null,
    }),
  ).toThrow(
    "agency_personnel fixture-assignment has license_id fixture-missing-license, which public.license does not hold.",
  );
});
