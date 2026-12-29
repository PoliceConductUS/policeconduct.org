import { expect, test } from "@playwright/test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "@astrojs/compiler-rs";
import { experimental_AstroContainer } from "astro/container";
import dotenv from "dotenv";
import { Client } from "pg";
import ts from "typescript";
import { formatMonth } from "../../src/lib/format.js";

let client: Client;
test.beforeAll(async () => {
  const configuredDatabaseUrl = process.env.DATABASE_URL;
  for (const path of [".env"])
    dotenv.config({ path, override: true, quiet: true });
  if (configuredDatabaseUrl !== undefined)
    process.env.DATABASE_URL = configuredDatabaseUrl;
  client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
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
  const compiled = transform(source, {
    internalURL: import.meta.resolve("astro/compiler-runtime"),
    resultScopedSlot: true,
    resolvePath: (specifier) =>
      specifier.startsWith("#src/")
        ? new URL(`../../src/${specifier.slice(5)}`, import.meta.url).href
        : specifier,
  });
  const code = ts.transpile(
    compiled.code
      .replace(/^import "<stdin>\?astro&type=style[^"\n]*";$/gm, "")
      .replace(/(["'])#src\/([^"']+)\1/g, (_match, _quote, path) =>
        JSON.stringify(new URL(`../../src/${path}`, import.meta.url).href),
      ),
    { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
  );
  const directory = await mkdtemp(join(tmpdir(), "personnel-post-fixture-"));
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

// The record keys the arrest section reads, by the view's dimension and count
// column. The section has no table for any other dimension.
const dimensionKeys: Record<
  string,
  [
    string,
    "arrest_count" | "charge_row_count" | "distinct_charge_record_count",
  ][]
> = {
  year: [["by_year", "arrest_count"]],
  month: [["by_month", "arrest_count"]],
  iso_week: [["by_iso_week", "arrest_count"]],
  day_of_week: [["by_day_of_week", "arrest_count"]],
  hour: [["by_hour", "arrest_count"]],
  charge_level: [
    ["arrests_by_level", "arrest_count"],
    ["charge_rows_by_level", "charge_row_count"],
    ["distinct_charge_records_by_level", "distinct_charge_record_count"],
  ],
  charge_literal: [
    ["arrests_by_offense", "arrest_count"],
    ["charge_rows_by_offense", "charge_row_count"],
    ["distinct_charge_records_by_offense", "distinct_charge_record_count"],
  ],
};
type Breakdowns = Record<string, Record<string, number>>;
// Every personnel scope's stored rows, as the record's `breakdowns`.
const storedBreakdowns = async () => {
  const { rows } = await client.query(
    `select agency_personnel_id, dimension, bucket, arrest_count, charge_row_count, distinct_charge_record_count
     from public.site_arrest_breakdown
     where agency_personnel_id is not null and dimension = any($1)`,
    [Object.keys(dimensionKeys)],
  );
  const scopes = new Map<string, Breakdowns>();
  for (const row of rows) {
    const breakdowns: Breakdowns = scopes.get(row.agency_personnel_id) ?? {};
    for (const [key, column] of dimensionKeys[row.dimension])
      (breakdowns[key] ??= {})[row.bucket] = row[column];
    scopes.set(row.agency_personnel_id, breakdowns);
  }
  return scopes;
};
type Coverage = {
  arrest_count: number;
  charge_row_count: number;
  distinct_charge_record_count: number;
};
const expectedRows = (
  key: string,
  buckets: Record<string, number>,
  c: Coverage,
) => {
  const total = key.startsWith("charge_rows_")
    ? c.charge_row_count
    : key.startsWith("distinct_charge_records_")
      ? c.distinct_charge_record_count
      : c.arrest_count;
  return Object.entries(buckets)
    .map(([label, count]) => [
      key === "by_month" ? formatMonth(label) : label,
      count.toLocaleString("en-US"),
      `${total === 0 ? "0.0" : ((count / total) * 100).toFixed(1)}%`,
    ])
    .sort((left, right) => left[0].localeCompare(right[0]));
};
const fixtureProfile = {
  id: "assignment-1",
  assignmentId: "assignment-1",
  agency: { name: "Example agency", href: null },
  coverage: {
    source: "example/arrests",
    firstMonth: "2020-01",
    lastMonth: "2020-02",
    totalArrests: 4,
    chargeRows: 5,
    distinctChargeRecords: 4,
    arrestsWithoutBeat: 0,
  },
  breakdowns: {
    by_year: { "2020": 4 },
    by_month: { "2020-02": 1, "2020-01": 3 },
    by_iso_week: { "2020-W01": 4 },
    by_day_of_week: { Mon: 4 },
  },
};

test("arrest profile loader retains exact assignment, source and all breakdowns", async () => {
  const { loadArrestProfilesForPersonnel } =
    await import("../../src/lib/data/arrest-profiles");
  const {
    rows: [row],
  } =
    await client.query(`select coverage.*, assignment.personnel_id, a.name, page.path as href
    from public.site_arrest_coverage coverage
    join public.agency_personnel assignment on assignment.id = coverage.agency_personnel_id
    join public.personnel personnel on personnel.id = assignment.personnel_id
    join public.agency a on a.id = coverage.agency_id
    left join public.page_path page on page.page_type = 'agency' and page.entity_kind = 'Agency'
      and page.entity_id = a.id and page.status = 'published'
    where personnel.slug = 'nicholas-carter-41fa56'`);
  const breakdowns = (await storedBreakdowns()).get(row.agency_personnel_id)!;
  const profiles = await loadArrestProfilesForPersonnel(row.personnel_id);
  expect(profiles).toHaveLength(1);
  const { beatMap, ...record } = profiles[0];
  expect(record).toEqual({
    id: row.agency_personnel_id,
    assignmentId: row.agency_personnel_id,
    agency: { name: row.name, href: row.href },
    coverage: {
      source: row.source_namespace,
      firstMonth: row.first_month,
      lastMonth: row.last_month,
      totalArrests: row.arrest_count,
      chargeRows: row.charge_row_count,
      distinctChargeRecords: row.distinct_charge_record_count,
      arrestsWithoutBeat: row.arrest_without_beat_count,
    },
    breakdowns,
  });
  for (const key of [
    "arrests_by_offense",
    "charge_rows_by_offense",
    "distinct_charge_records_by_offense",
  ])
    expect(Object.keys(breakdowns[key]).length).toBeGreaterThan(0);
  const { rows: beats } = await client.query(
    `select beat.code, breakdown.arrest_count from public.site_arrest_breakdown breakdown
     join public.police_beat beat on beat.id = breakdown.bucket
     where breakdown.agency_personnel_id = $1 and breakdown.dimension = 'arrest_beat'`,
    [row.agency_personnel_id],
  );
  const collator = new Intl.Collator("en", { numeric: true });
  expect(beatMap!.beats.map((beat) => [beat.code, beat.count])).toEqual(
    beats
      .map((beat) => [beat.code, beat.arrest_count])
      .sort((left, right) => collator.compare(left[0], right[0])),
  );
  expect(await loadArrestProfilesForPersonnel("no-such-personnel")).toEqual([]);
});

test("arrest section names its stored source with no date, months as month and year", async ({
  page,
}) => {
  await page.setContent(
    await renderComponent("PersonnelArrestProfiles", {
      profiles: [fixtureProfile],
    }),
  );
  const section = page.locator("#arrest-records");
  await expect(section.locator("p").filter({ hasText: "Source:" })).toHaveText(
    "Source: example/arrests",
  );
  await expect(section).not.toContainText("Updated");
  await expect(section).toContainText(
    "Recorded months: January 2020 to February 2020",
  );
  // Rows stay in the order of the stored month.
  await expect(
    section.locator('table[data-breakdown="by_month"] tbody th'),
  ).toHaveText(["January 2020", "February 2020"]);
  await expect(
    section.locator('table[data-breakdown="by_iso_week"] tbody th'),
  ).toHaveText(["2020-W01"]);
  await expect(section.locator("article")).toHaveAttribute(
    "data-arrest-profile-id",
    "assignment-1",
  );
});

test("personnel page displays every recorded arrest row and share", async ({
  page,
}) => {
  const {
    rows: [row],
  } =
    await client.query(`select coverage.* from public.site_arrest_coverage coverage
    join public.agency_personnel assignment on assignment.id = coverage.agency_personnel_id
    join public.personnel p on p.id = assignment.personnel_id where p.slug = 'nicholas-carter-41fa56'`);
  const breakdowns = (await storedBreakdowns()).get(row.agency_personnel_id)!;
  await page.goto("/personnel/nicholas-carter-41fa56/");
  const section = page.locator("#arrest-records");
  await expect(
    section.getByRole("heading", { name: "Arrest records", exact: true }),
  ).toBeVisible();
  await expect(section.locator("p").filter({ hasText: "Source:" })).toHaveText(
    `Source: ${row.source_namespace}`,
  );
  await expect(section).not.toContainText("Updated");
  await expect(section).toContainText(
    `Recorded months: ${formatMonth(row.first_month)} to ${formatMonth(row.last_month)}`,
  );
  await expect(section).toContainText(
    "These are recorded arrests where this officer was the arresting officer.",
  );
  await expect(section).toContainText("Source wording is kept as recorded.");
  await expect(section).not.toContainText("linked to this agency assignment");
  await expect(section).not.toContainText("unknown groups");
  // The residential-tract table is not shown, so its sentence is not either.
  await expect(section).toContainText(
    "Arrest-location beats use supplied polygons without historical boundary dates.",
  );
  await expect(section).not.toContainText("Residential tracts");
  // The district table is removed until Irving PD says what `District` means.
  await expect(
    section.locator('table[data-breakdown="by_source_district"]'),
  ).toHaveCount(0);
  await expect(section).not.toContainText("District");
  expect(Object.keys(breakdowns).sort()).toEqual(
    Object.values(dimensionKeys)
      .flat()
      .map(([key]) => key)
      .sort(),
  );
  await expect(section.locator("table[data-breakdown]")).toHaveCount(
    Object.keys(breakdowns).length,
  );
  for (const [key, buckets] of Object.entries(breakdowns)) {
    const table = section.locator(`table[data-breakdown="${key}"]`);
    expect(await table.locator("tbody tr").count()).toBe(
      Object.keys(buckets).length,
    );
    const rendered = await table
      .locator("tbody tr")
      .evaluateAll((rows) =>
        rows.map((row) =>
          [...row.children].map((cell, index) =>
            index === 0
              ? cell.textContent!
              : cell.textContent!.trim().replace(/\s+(?=%$)/, ""),
          ),
        ),
      );
    expect(
      rendered.sort((left, right) => left[0].localeCompare(right[0])),
    ).toEqual(expectedRows(key, buckets, row));
  }
  await expect(
    section.getByRole("link", {
      name: "Irving Police Department",
      exact: true,
    }),
  ).toHaveAttribute("href", /\/irving\/[^/]+\/$/);
  const {
    rows: [absent],
  } =
    await client.query(`select p.slug from public.personnel p join public.agency_personnel assignment on assignment.personnel_id=p.id
    join public.page_path page on page.page_type = 'personnel' and page.entity_kind = 'Personnel' and page.entity_id = p.id and page.status = 'published'
    where not exists (select 1 from public.site_arrest_coverage coverage join public.agency_personnel a on a.id=coverage.agency_personnel_id where a.personnel_id=p.id) limit 1`);
  await page.goto(`/personnel/${absent.slug}/`);
  await expect(page.locator("#arrest-records")).toHaveCount(0);
});

test("death notice links the optional source and omits an absent source", async ({
  page,
}) => {
  await page.setContent(
    await renderComponent("PersonnelDeceasedNotice", {
      message: "Recorded death notice",
      source: "https://example.org/source",
    }),
  );
  await expect(
    page.getByRole("link", { name: "Death source" }),
  ).toHaveAttribute("href", "https://example.org/source");
  await page.setContent(
    await renderComponent("PersonnelDeceasedNotice", {
      message: "Recorded death notice",
      source: null,
    }),
  );
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.locator("body")).toContainText("Recorded death notice");
  await page.setContent(
    await renderComponent("PersonnelDeceasedNotice", {
      message: null,
      source: null,
    }),
  );
  await expect(page.locator("body")).toHaveText("Status: Deceased.");
});

test("recorded name and former agency label retain exact license relationship", async ({
  page,
}) => {
  const {
    rows: [person],
  } = await client.query(`select p.* from public.personnel p
 join public.page_path page on page.page_type = 'personnel' and page.entity_kind = 'Personnel' and page.entity_id = p.id and page.status = 'published'
 where p.middle_name is not null and p.last_name is not null
 and exists(select 1 from public.agency_personnel a
   join public.license l on l.id=a.license_id
   join public.authority_license al on al.id=l.authority_license_id
   where a.personnel_id=p.id)
 and not exists(select 1 from public.site_agency_personnel_employment e where e.personnel_id=p.id and e.employment_status in ('Current', 'Unknown'))
 order by p.id limit 1`);
  await page.goto(`/personnel/${person.slug}/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    [
      person.prefix,
      person.first_name,
      person.middle_name,
      person.last_name,
      person.suffix,
    ]
      .filter(Boolean)
      .join(" "),
  );
  await expect(page.locator(".personnel-current-line")).toContainText(
    "Most recent agency:",
  );
  const { rows: assignments } = await client.query(
    `select a.id, a.license_id, al.name from public.agency_personnel a join public.license l on l.id=a.license_id join public.authority_license al on al.id=l.authority_license_id where a.personnel_id=$1`,
    [person.id],
  );
  expect(assignments.length).toBeGreaterThan(0);
  for (const assignment of assignments) {
    const link = page.locator(
      `[data-agency-assignment-id="${assignment.id}"] a[href="#license-${assignment.license_id}"]`,
    );
    await expect(link).toHaveText(assignment.name);
    await expect(
      page.locator(`[id="license-${assignment.license_id}"]`),
    ).toHaveCount(1);
  }
});

test("Arrests metric shows the recorded arrest count and omits it for absent profiles", async ({
  page,
}) => {
  await page.goto("/personnel/nicholas-carter-41fa56/");
  const {
    rows: [profile],
  } = await client.query(
    `select coverage.arrest_count as total from public.site_arrest_coverage coverage join public.agency_personnel a on a.id=coverage.agency_personnel_id join public.personnel p on p.id=a.personnel_id where p.slug='nicholas-carter-41fa56'`,
  );
  const metric = page
    .locator(".entity-metric-cell")
    .filter({ has: page.locator(".ledger-label", { hasText: /^Arrests$/ }) });
  await expect(metric.locator(".ledger-value")).toHaveText(
    profile.total.toLocaleString("en-US"),
  );
  await expect(metric.locator(".ledger-meta")).toHaveText("Recorded arrests");
  await expect(
    metric.getByRole("link", { name: "View records", exact: true }),
  ).toHaveAttribute("href", "#arrest-records");
  const {
    rows: [absent],
  } = await client.query(
    `select p.slug from public.personnel p join public.page_path page on page.page_type = 'personnel' and page.entity_kind = 'Personnel' and page.entity_id = p.id and page.status = 'published' where exists(select 1 from public.agency_personnel a where a.personnel_id=p.id) and not exists(select 1 from public.site_arrest_coverage coverage join public.agency_personnel a on a.id=coverage.agency_personnel_id where a.personnel_id=p.id) limit 1`,
  );
  await page.goto(`/personnel/${absent.slug}/`);
  await expect(metric.locator(".ledger-value")).toHaveText("--");
  await expect(metric.locator(".ledger-meta")).toHaveCount(0);
  await expect(metric.getByRole("link")).toHaveCount(0);
});

test("mobile arrest tables show every column without horizontal scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const {
    rows: [scope],
  } = await client.query(
    `select a.id from public.agency_personnel a join public.personnel p on p.id=a.personnel_id join public.site_arrest_coverage coverage on coverage.agency_personnel_id=a.id where p.slug='nicholas-carter-41fa56'`,
  );
  const breakdowns = (await storedBreakdowns()).get(scope.id)!;
  await page.goto("/personnel/nicholas-carter-41fa56/");
  const section = page.locator("#arrest-records");
  await expect(section).toBeVisible();
  await section
    .locator("details")
    .evaluateAll((details) =>
      details.forEach((detail) => detail.setAttribute("open", "")),
    );
  const tables = section.locator("table[data-breakdown]");
  expect(await tables.count()).toBe(Object.keys(breakdowns).length);
  for (const table of await tables.all()) {
    const size = await table.evaluate((element) => {
      const container = element.parentElement!;
      return {
        scroll: container.scrollWidth,
        width: container.clientWidth,
        cells: [...element.querySelectorAll("th, td")].map((cell) => ({
          right: cell.getBoundingClientRect().right,
          font: Number.parseFloat(getComputedStyle(cell).fontSize),
        })),
      };
    });
    expect(size.scroll).toBeLessThanOrEqual(size.width + 1);
    expect(
      size.cells.every((cell) => cell.right <= 390 && cell.font >= 16),
    ).toBe(true);
  }
});

test("every live arrest profile renders exactly its stored breakdowns and buckets", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { loadArrestProfilesForPersonnel } =
    await import("../../src/lib/data/arrest-profiles");
  const { rows } =
    await client.query(`select coverage.*, assignment.personnel_id
    from public.site_arrest_coverage coverage
    join public.agency_personnel assignment on assignment.id=coverage.agency_personnel_id
    order by coverage.agency_personnel_id`);
  expect(rows.length).toBeGreaterThan(0);
  const stored = await storedBreakdowns();
  for (let offset = 0; offset < rows.length; offset += 10) {
    const batch = rows.slice(offset, offset + 10);
    const profiles = [];
    for (const row of batch) {
      const loaded = await loadArrestProfilesForPersonnel(row.personnel_id);
      const profile = loaded.find(
        (item) => item.id === row.agency_personnel_id,
      );
      expect(profile).toBeDefined();
      expect(profile!.breakdowns).toEqual(stored.get(row.agency_personnel_id));
      profiles.push(profile);
    }
    const html = await renderComponent("PersonnelArrestProfiles", { profiles });
    const rendered = await page.evaluate((html) => {
      const document = new DOMParser().parseFromString(html, "text/html");
      return [...document.querySelectorAll("[data-arrest-profile-id]")].map(
        (article) => ({
          id: article.getAttribute("data-arrest-profile-id"),
          tables: [...article.querySelectorAll("table[data-breakdown]")].map(
            (table) => ({
              key: table.getAttribute("data-breakdown"),
              rows: [...table.querySelectorAll("tbody tr")].map((row) =>
                [...row.children].map((cell, index) =>
                  index === 0
                    ? cell.textContent!
                    : cell.textContent!.trim().replace(/\s+(?=%$)/, ""),
                ),
              ),
            }),
          ),
        }),
      );
    }, html);
    expect(rendered).toHaveLength(batch.length);
    for (const row of batch) {
      const breakdowns = stored.get(row.agency_personnel_id)!;
      const actual = rendered.find(
        (item) => item.id === row.agency_personnel_id,
      )!;
      expect(actual.tables.map((table) => table.key).sort()).toEqual(
        Object.keys(breakdowns).sort(),
      );
      for (const [key, buckets] of Object.entries(breakdowns)) {
        const actualRows = actual.tables.find(
          (table) => table.key === key,
        )!.rows;
        expect(actualRows.sort((a, b) => a[0].localeCompare(b[0]))).toEqual(
          expectedRows(key, buckets, row),
        );
      }
    }
  }
});

test("arrest component fails for missing required or malformed present maps", async () => {
  const { loadArrestProfilesForPersonnel } =
    await import("../../src/lib/data/arrest-profiles");
  const {
    rows: [row],
  } = await client.query(
    `select personnel_id from public.agency_personnel assignment join public.site_arrest_coverage coverage on coverage.agency_personnel_id=assignment.id order by coverage.agency_personnel_id limit 1`,
  );
  const [profile] = await loadArrestProfilesForPersonnel(row.personnel_id);
  for (const malformed of [
    { ...profile.breakdowns, by_year: undefined },
    { ...profile.breakdowns, arrests_by_offense: null },
    { ...profile.breakdowns, arrests_by_offense: undefined },
  ]) {
    await expect(
      renderComponent("PersonnelArrestProfiles", {
        profiles: [{ ...profile, breakdowns: malformed }],
      }),
    ).rejects.toThrow(/Cannot convert undefined or null to object/);
  }
});
