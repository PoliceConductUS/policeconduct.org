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

test("arrest profile loader retains exact assignment, source and all breakdowns", async () => {
  const { loadArrestProfilesForPersonnel } =
    await import("../../src/lib/data/arrest-profiles");
  const {
    rows: [row],
  } =
    await client.query(`select ap.*, personnel.id as personnel_id, a.name, page.path as href
    from public.arrest_profile ap join public.agency_personnel assignment on assignment.id = ap.agency_personnel_id
    join public.personnel personnel on personnel.id = assignment.personnel_id
    join public.agency a on a.id = assignment.agency_id
    left join public.page_path page on page.page_type = 'agency' and page.entity_kind = 'Agency'
      and page.entity_id = a.id and page.status = 'published'
    where personnel.slug = 'nicholas-carter-41fa56'`);
  const profiles = await loadArrestProfilesForPersonnel(row.personnel_id);
  expect(profiles).toHaveLength(1);
  expect(profiles[0]).toMatchObject({
    id: row.id,
    assignmentId: row.agency_personnel_id,
    coverage: row.coverage,
    breakdowns: row.breakdowns,
    agency: { name: row.name, href: row.href },
  });
  expect(await loadArrestProfilesForPersonnel("no-such-personnel")).toEqual([]);
});

test("personnel page displays every recorded arrest row and share", async ({
  page,
}) => {
  const {
    rows: [row],
  } = await client.query(`select ap.* from public.arrest_profile ap
    join public.agency_personnel assignment on assignment.id = ap.agency_personnel_id
    join public.personnel p on p.id = assignment.personnel_id where p.slug = 'nicholas-carter-41fa56'`);
  await page.goto("/personnel/nicholas-carter-41fa56/");
  const section = page.locator("#arrest-records");
  await expect(
    section.getByRole("heading", { name: "Arrest records", exact: true }),
  ).toBeVisible();
  await expect(section).toContainText(row.coverage.source);
  await expect(section).toContainText(row.coverage.firstMonth);
  await expect(section).toContainText(row.coverage.lastMonth);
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
  for (const [key, buckets] of Object.entries(row.breakdowns).filter(
    ([key]) =>
      key !== "cells" &&
      key !== "residential_income_by_tract" &&
      key !== "by_arrest_beat" &&
      key !== "by_income_status" &&
      key !== "by_source_district" &&
      key !== "by_beat_status" &&
      key !== "by_residential_tract",
  )) {
    const table = section.locator(`table[data-breakdown="${key}"]`);
    expect(await table.locator("tbody tr").count()).toBe(
      Object.keys(buckets as object).length,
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
    const total = key.startsWith("charge_rows_")
      ? row.coverage.chargeRows
      : key.startsWith("distinct_charge_records_")
        ? row.coverage.distinctChargeRecords
        : row.coverage.totalArrests;
    const expected = Object.entries(buckets as Record<string, number>).map(
      ([label, count]) => [
        label,
        count.toLocaleString("en-US"),
        `${total === 0 ? "0.0" : ((count / total) * 100).toFixed(1)}%`,
      ],
    );
    const order = (left: string[], right: string[]) =>
      left[0].localeCompare(right[0]);
    expect(rendered.sort(order)).toEqual(expected.sort(order));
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
    where not exists (select 1 from public.arrest_profile ap join public.agency_personnel a on a.id=ap.agency_personnel_id where a.personnel_id=p.id) limit 1`);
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
    `select (profile.coverage->>'totalArrests')::int as total from public.arrest_profile profile join public.agency_personnel a on a.id=profile.agency_personnel_id join public.personnel p on p.id=a.personnel_id where p.slug='nicholas-carter-41fa56'`,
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
    `select p.slug from public.personnel p join public.page_path page on page.page_type = 'personnel' and page.entity_kind = 'Personnel' and page.entity_id = p.id and page.status = 'published' where exists(select 1 from public.agency_personnel a where a.personnel_id=p.id) and not exists(select 1 from public.arrest_profile profile join public.agency_personnel a on a.id=profile.agency_personnel_id where a.personnel_id=p.id) limit 1`,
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
  await page.goto("/personnel/nicholas-carter-41fa56/");
  const section = page.locator("#arrest-records");
  await expect(section).toBeVisible();
  await section
    .locator("details")
    .evaluateAll((details) =>
      details.forEach((detail) => detail.setAttribute("open", "")),
    );
  const tables = section.locator("table");
  expect(await tables.count()).toBe(11);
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
    await client.query(`select profile.*, assignment.personnel_id, p.slug
    from public.arrest_profile profile
    join public.agency_personnel assignment on assignment.id=profile.agency_personnel_id
    join public.personnel p on p.id=assignment.personnel_id order by profile.id`);
  expect(rows.length).toBeGreaterThan(0);
  for (let offset = 0; offset < rows.length; offset += 10) {
    const batch = rows.slice(offset, offset + 10);
    const profiles = [];
    for (const row of batch) {
      const loaded = await loadArrestProfilesForPersonnel(row.personnel_id);
      const profile = loaded.find((item) => item.id === row.id);
      expect(profile).toBeDefined();
      expect(profile!.breakdowns).toEqual(row.breakdowns);
      profiles.push(profile);
    }
    const html = await renderComponent("PersonnelArrestProfiles", { profiles });
    const rendered = await page.evaluate((html) => {
      const document = new DOMParser().parseFromString(html, "text/html");
      return [...document.querySelectorAll("[data-arrest-profile-id]")].map(
        (article) => ({
          id: article.getAttribute("data-arrest-profile-id"),
          tables: [...article.querySelectorAll("table")].map((table) => ({
            key: table.getAttribute("data-breakdown"),
            rows: [...table.querySelectorAll("tbody tr")].map((row) =>
              [...row.children].map((cell, index) =>
                index === 0
                  ? cell.textContent!
                  : cell.textContent!.trim().replace(/\s+(?=%$)/, ""),
              ),
            ),
          })),
        }),
      );
    }, html);
    expect(rendered).toHaveLength(batch.length);
    for (const row of batch) {
      const actual = rendered.find((item) => item.id === row.id)!;
      expect(actual.tables.map((table) => table.key).sort()).toEqual(
        Object.keys(row.breakdowns)
          .filter(
            (key) =>
              key !== "cells" &&
              key !== "residential_income_by_tract" &&
              key !== "by_arrest_beat" &&
              key !== "by_income_status" &&
              key !== "by_source_district" &&
              key !== "by_beat_status" &&
              key !== "by_residential_tract",
          )
          .sort(),
      );
      for (const [key, buckets] of Object.entries(row.breakdowns).filter(
        ([key]) =>
          key !== "cells" &&
          key !== "residential_income_by_tract" &&
          key !== "by_arrest_beat" &&
          key !== "by_income_status" &&
          key !== "by_source_district" &&
          key !== "by_beat_status" &&
          key !== "by_residential_tract",
      )) {
        const actualRows = actual.tables.find(
          (table) => table.key === key,
        )!.rows;
        const expectedRows = Object.entries(
          buckets as Record<string, number>,
        ).map(([label, count]) => [
          label,
          count.toLocaleString("en-US"),
          `${(key.startsWith("charge_rows_") ? row.coverage.chargeRows : key.startsWith("distinct_charge_records_") ? row.coverage.distinctChargeRecords : row.coverage.totalArrests) === 0 ? "0.0" : ((count / (key.startsWith("charge_rows_") ? row.coverage.chargeRows : key.startsWith("distinct_charge_records_") ? row.coverage.distinctChargeRecords : row.coverage.totalArrests)) * 100).toFixed(1)}%`,
        ]);
        expect(actualRows.sort((a, b) => a[0].localeCompare(b[0]))).toEqual(
          expectedRows.sort((a, b) => a[0].localeCompare(b[0])),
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
    `select personnel_id from public.agency_personnel assignment join public.arrest_profile profile on profile.agency_personnel_id=assignment.id order by profile.id limit 1`,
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
