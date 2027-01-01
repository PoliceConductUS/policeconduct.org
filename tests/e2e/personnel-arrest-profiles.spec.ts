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

const sourceRoot = new URL("../../src/", import.meta.url);
const transpile = (code: string) =>
  ts.transpile(code, {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
  });
type Scripts = ReturnType<typeof transform>["scripts"];

// Compiles a component, and each component it imports, into directory so
// Node can load them. Other #src imports point at their source files. Each
// component's scripts are kept under its file name, which the compiler puts in
// the script's ID.
const compileComponent = async (
  name: string,
  directory: string,
  css: string[],
  scripts: Map<string, Scripts>,
) => {
  const filename = `${name}.astro`;
  const source = await readFile(
    new URL(`components/${filename}`, sourceRoot),
    "utf8",
  );
  const compiled = transform(source, {
    filename,
    internalURL: import.meta.resolve("astro/compiler-runtime"),
    resultScopedSlot: true,
    resolvePath: (specifier) => specifier,
  });
  css.push(...compiled.css);
  scripts.set(filename, compiled.scripts);
  let code = transpile(
    compiled.code
      .split("\n")
      .filter(
        (line) =>
          !line.startsWith(`import "${filename}?astro&type=style`) &&
          line !== 'import "leaflet/dist/leaflet.css";',
      )
      .join("\n"),
  );
  for (const [, specifier] of code.matchAll(/from "(#src\/[^"]+)"/g)) {
    const child = /^#src\/components\/([^/]+)\.astro$/.exec(specifier)?.[1];
    const target = child
      ? pathToFileURL(await compileComponent(child, directory, css, scripts))
          .href
      : new URL(specifier.slice("#src/".length), sourceRoot).href;
    code = code.replaceAll(`"${specifier}"`, JSON.stringify(target));
  }
  const path = join(directory, `${name}.mjs`);
  await writeFile(path, code);
  return path;
};

const renderComponent = async (
  name: string,
  props: Record<string, unknown>,
) => {
  const directory = await mkdtemp(join(tmpdir(), "personnel-post-fixture-"));
  try {
    const css: string[] = [];
    const scripts = new Map<string, Scripts>();
    const path = await compileComponent(name, directory, css, scripts);
    const { default: component } = await import(pathToFileURL(path).href);
    const container = await experimental_AstroContainer.create({
      resolve: async (id) => {
        const url = new URL(id, "https://fixture.test");
        const script = scripts.get(url.pathname.slice(1))?.[
          Number(url.searchParams.get("index"))
        ];
        if (
          !id.includes("type=script") ||
          script?.type !== "inline" ||
          typeof script.code !== "string"
        ) {
          throw new Error(`Unexpected fixture asset: ${id}`);
        }
        return `data:text/javascript,${encodeURIComponent(transpile(script.code.replace('import L from "leaflet";', "const L = window.L;")))}`;
      },
    });
    return `<style>${css.join("\n")}</style>${await container.renderToString(component, { props })}`;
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
    arrestsWithoutIncomeBand: 0,
  },
  breakdowns: {
    by_year: { "2020": 4 },
    by_month: { "2020-02": 1, "2020-01": 3 },
    by_iso_week: { "2020-W01": 4 },
    by_day_of_week: { Mon: 4 },
  },
  incomeRows: [] as object[],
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
  // The scope's stored income rows with their band, in `lower_limit` order.
  const { rows: income } = await client.query(
    `select breakdown.bucket, breakdown.arrest_count, band.label
     from public.site_arrest_breakdown breakdown
     join public.household_income_band band on band.id = breakdown.bucket
     where breakdown.agency_personnel_id = $1 and breakdown.dimension = 'income_band'
     order by band.lower_limit`,
    [row.agency_personnel_id],
  );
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
      arrestsWithoutIncomeBand: row.arrest_without_income_band_count,
    },
    breakdowns,
    incomeRows: income.map((band) => ({
      bucket: band.bucket,
      arrestCount: band.arrest_count,
      label: band.label,
    })),
  });
  expect(income.length).toBeGreaterThan(0);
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

const beatGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [-97, 32],
      [-96, 32],
      [-96, 33],
      [-97, 32],
    ],
  ],
};
const fixtureBeatMap = {
  beats: [
    {
      code: "21",
      name: "21",
      geometry: beatGeometry,
      count: 3,
      anchor: [32.25, -96.5],
    },
  ],
};
const withBeats = (arrestsWithoutBeat: number, beatMap?: object) => ({
  ...fixtureProfile,
  coverage: { ...fixtureProfile.coverage, arrestsWithoutBeat },
  beatMap,
});
const fixtureIncomeRows = [
  { bucket: "band-low", arrestCount: 1, label: "Under $25,000" },
  { bucket: "band-high", arrestCount: 2, label: "$150,000 or more" },
];
// The same assignment with income rows and a stored count of arrests with no
// neighborhood income.
const withIncome = (
  profile: ReturnType<typeof withBeats>,
  incomeRows: object[],
  arrestsWithoutIncomeBand: number,
) => ({
  ...profile,
  coverage: { ...profile.coverage, arrestsWithoutIncomeBand },
  incomeRows,
});
// Leaflet and the colours the page gets from the site styles.
const mapStyles = async () =>
  `<style>:root{--ipc-color-teal:#006b68;--ipc-color-paper:#fff;--ipc-color-rule:#aaa;--ipc-color-ink:#222} ${await readFile("node_modules/leaflet/dist/leaflet.css", "utf8")}</style>`;

test("an assignment with beat rows shows its beat map last, under the tables", async ({
  page,
}) => {
  const html = await renderComponent("PersonnelArrestProfiles", {
    profiles: [withIncome(withBeats(0, fixtureBeatMap), fixtureIncomeRows, 0)],
  });
  await page.addScriptTag({ path: "node_modules/leaflet/dist/leaflet.js" });
  await page.setContent(`${await mapStyles()}${html}`);
  const article = page.locator("#arrest-records article");
  const map = article.locator("[data-arrest-beat-map]");
  await expect(map).toHaveCount(1);
  await expect(map).toBeVisible();
  await expect(page.locator(".leaflet-tooltip")).toHaveText(["21 · 3"]);
  const panel = article.locator(".arrest-beat-panel");
  await expect(
    panel.getByRole("heading", { level: 4, name: "Arrests by police beat" }),
  ).toBeVisible();
  await expect(panel).toContainText(
    "Example agency · January 2020 to February 2020 · Arrests where this officer was the arresting officer",
  );
  await expect(panel).not.toContainText("Source:");
  // The map is the last element: after the last count table, no table after it.
  expect(
    await article.evaluate((element) => {
      // The map component's own <script> follows its panel.
      const children = [...element.children].filter(
        (child) => child.tagName !== "SCRIPT",
      );
      const panel = element.querySelector(".arrest-beat-panel")!;
      return {
        last: children.at(-1) === panel,
        previous: panel.previousElementSibling!.tagName,
        // The income table comes before the map.
        previousCaption:
          panel.previousElementSibling!.querySelector("caption")!.textContent,
        tablesAfter: children
          .slice(children.indexOf(panel) + 1)
          .filter((child) => child.querySelector("table")).length,
        tablesInside: panel.querySelectorAll("table").length,
      };
    }),
  ).toEqual({
    last: true,
    previous: "DETAILS",
    previousCaption: "Estimated household income",
    tablesAfter: 0,
    tablesInside: 0,
  });
  await expect(article).not.toContainText("No police beat is recorded");
});

test("arrests with no beat are counted in a sentence under the map, or alone", async ({
  page,
  browser,
}) => {
  const styles = await mapStyles();
  const sentence =
    "No police beat is recorded for 165 of this officer's arrests.";
  const html = `${styles}${await renderComponent("PersonnelArrestProfiles", {
    profiles: [withBeats(165, fixtureBeatMap)],
  })}`;
  await page.addScriptTag({ path: "node_modules/leaflet/dist/leaflet.js" });
  await page.setContent(html);
  // Only the map component's own <script> sits between its panel and the sentence.
  const afterMap = page.locator(
    "#arrest-records .arrest-beat-panel + script + p",
  );
  await expect(afterMap).toHaveText(sentence);
  await expect(page.locator("[data-arrest-beat-map]")).toBeVisible();
  // The count list is closed, and the sentence shows.
  await expect(page.locator(".arrest-beat-counts")).not.toBeVisible();
  await expect(afterMap).toBeVisible();
  expect(
    await page
      .locator("#arrest-records article")
      .evaluate((element) => element.lastElementChild!.textContent),
  ).toBe(sentence);
  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.setContent(html);
  // The income table, then its sentence, then the map, then its sentence.
  await page.setContent(
    `${styles}${await renderComponent("PersonnelArrestProfiles", {
      profiles: [
        withIncome(withBeats(165, fixtureBeatMap), fixtureIncomeRows, 138),
      ],
    })}`,
  );
  expect(
    await page.locator("#arrest-records article").evaluate((element) =>
      [...element.children]
        .filter((child) => child.tagName !== "SCRIPT")
        .slice(-4)
        .map((child) =>
          child.tagName === "P"
            ? child.textContent
            : (child.querySelector("caption, h4")?.textContent ?? null),
        ),
    ),
  ).toEqual([
    "Estimated household income",
    "No neighborhood income is recorded for 138 of this officer's arrests.",
    "Arrests by police beat",
    sentence,
  ]);
  await expect(plain.locator("[data-arrest-beat-map]")).not.toBeVisible();
  await expect(
    plain.locator("#arrest-records .arrest-beat-panel + script + p"),
  ).toBeVisible();
  await expect(
    plain.locator("#arrest-records .arrest-beat-panel + script + p"),
  ).toHaveText(sentence);
  await context.close();

  await page.setContent(
    `${styles}${await renderComponent("PersonnelArrestProfiles", {
      profiles: [withBeats(1200, fixtureBeatMap)],
    })}`,
  );
  await expect(page.locator("#arrest-records")).toContainText(
    "No police beat is recorded for 1,200 of this officer's arrests.",
  );

  await page.setContent(
    await renderComponent("PersonnelArrestProfiles", {
      profiles: [withIncome(withBeats(6), [], 6)],
    }),
  );
  const alone = page.locator("#arrest-records article");
  await expect(alone.locator("[data-arrest-beat-map]")).toHaveCount(0);
  await expect(alone.locator(".arrest-beat-panel")).toHaveCount(0);
  expect(
    await alone.evaluate((element) => {
      const previous = element.lastElementChild!.previousElementSibling!;
      return {
        last: element.lastElementChild!.textContent,
        // The sentence about neighborhood income comes before it, and both
        // come after the last count table.
        previous: previous.textContent,
        beforeBoth: previous.previousElementSibling!.tagName,
      };
    }),
  ).toEqual({
    last: "No police beat is recorded for 6 of this officer's arrests.",
    previous:
      "No neighborhood income is recorded for 6 of this officer's arrests.",
    beforeBoth: "DETAILS",
  });
  await expect(alone.locator("table:not([data-breakdown])")).toHaveCount(0);

  await page.setContent(
    await renderComponent("PersonnelArrestProfiles", {
      profiles: [withBeats(0)],
    }),
  );
  await expect(page.locator("#arrest-records article")).toBeVisible();
  await expect(page.locator("#arrest-records")).not.toContainText(
    "No police beat is recorded",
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
  await expect(
    page
      .locator(".personnel-profile-aside")
      .getByText("Most recent agency", { exact: true }),
  ).toHaveCount(1);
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
