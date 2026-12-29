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
test("agency arrest loader uses the imported agency profile without summing personnel", async () => {
  const { loadArrestProfilesForAgency } =
    await import("../../src/lib/data/arrest-profiles");
  const {
    rows: [row],
  } = await client.query(`select profile.*, a.name, page.path href
    from public.agency_arrest_profile profile join public.agency a on a.id=profile.agency_id
    left join public.page_path page on page.page_type='agency' and page.entity_kind='Agency'
      and page.entity_id=a.id and page.status='published'
    where a.slug='irving-police-department-049f9a'`);
  expect(row).toBeDefined();
  const profiles = await loadArrestProfilesForAgency(row.agency_id);
  expect(profiles).toHaveLength(1);
  expect(profiles[0]).toMatchObject({
    id: row.id,
    agencyId: row.agency_id,
    coverage: row.coverage,
    breakdowns: row.breakdowns,
    agency: { name: row.name, href: row.href },
  });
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
