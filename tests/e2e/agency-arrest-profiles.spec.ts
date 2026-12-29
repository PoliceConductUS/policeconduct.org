import { expect, test } from "@playwright/test";
import dotenv from "dotenv";
import { Client } from "pg";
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
test("agency arrest loader uses the agency scope without summing personnel", async () => {
  const { loadArrestProfilesForAgency } =
    await import("../../src/lib/data/arrest-profiles");
  const {
    rows: [row],
  } = await client.query(`select coverage.*, a.name, page.path href
    from public.site_arrest_coverage coverage join public.agency a on a.id=coverage.agency_id
    left join public.page_path page on page.page_type='agency' and page.entity_kind='Agency'
      and page.entity_id=a.id and page.status='published'
    where a.slug='irving-police-department-049f9a' and coverage.agency_personnel_id is null`);
  expect(row).toBeDefined();
  const { rows: beats } = await client.query(
    `select beat.code, breakdown.arrest_count from public.site_arrest_breakdown breakdown
     join public.police_beat beat on beat.id = breakdown.bucket
     where breakdown.agency_id = $1 and breakdown.agency_personnel_id is null
       and breakdown.dimension = 'arrest_beat'`,
    [row.agency_id],
  );
  expect(beats.length).toBeGreaterThan(0);
  const profiles = await loadArrestProfilesForAgency(row.agency_id);
  expect(profiles).toHaveLength(1);
  expect(profiles[0]).not.toHaveProperty("id");
  expect(profiles[0]).toMatchObject({
    agencyId: row.agency_id,
    coverage: {
      source: row.source_namespace,
      firstMonth: row.first_month,
      lastMonth: row.last_month,
      totalArrests: row.arrest_count,
    },
    agency: { name: row.name, href: row.href },
  });
  const collator = new Intl.Collator("en", { numeric: true });
  expect(
    profiles[0].beatMap!.beats.map((beat) => [beat.code, beat.count]),
  ).toEqual(
    beats
      .map((beat) => [beat.code, beat.arrest_count])
      .sort((left, right) => collator.compare(left[0], right[0])),
  );
  expect(await loadArrestProfilesForAgency("no-such-agency")).toEqual([]);
});
test("Irving agency page shows a beat map without the deferred full arrest display", async ({
  page,
}) => {
  await page.goto("/tx/dallas-county/irving/irving-police-department-049f9a/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Irving");
  await expect(page.locator("#arrest-records")).toHaveCount(0);
  await expect(page.locator("[data-arrest-beat-map]")).toBeVisible();
  const panel = page.locator(".arrest-beat-panel");
  await expect(
    panel.getByRole("heading", { level: 2, name: "Arrests by police beat" }),
  ).toBeVisible();
  await expect(panel).toContainText(
    /Irving Police Department · [A-Z][a-z]+ \d{4} to [A-Z][a-z]+ \d{4} · Agency arrests/,
  );
  await expect(panel).toContainText(
    /Source: \S+\. Boundaries are the supplied map snapshot/,
  );
  await expect(panel.locator(".arrest-beat-counts li").first()).toHaveText(
    /^\S+: [\d,]+ arrests$/,
  );
  await expect(panel).not.toContainText("Total");
  await expect(panel).not.toContainText("Not mapped");
  await expect(panel).not.toContainText(/patrol beat/i);
});
