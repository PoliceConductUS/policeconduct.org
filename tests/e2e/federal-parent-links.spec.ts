import { expect, test } from "@playwright/test";
import dotenv from "dotenv";
import { Client } from "pg";

type FederalOffice = {
  agency_id: string;
  agency_name: string;
  canonical_path: string;
  federal_name: string;
  federal_slug: string;
  published_path: string | null;
};

type FederalParent = { name: string; slug: string };

let offices: FederalOffice[];
let parents: FederalParent[];

const fixtureEnv: Record<string, string> = {};
for (const path of [".env"]) {
  dotenv.config({ path, processEnv: fixtureEnv, override: true, quiet: true });
}
const databaseUrl = process.env.DATABASE_URL ?? fixtureEnv.DATABASE_URL;

const client = new Client({ connectionString: databaseUrl });
await client.connect();
try {
  parents = (
    await client.query<FederalParent>(
      "select name, slug from public.federal_agency order by name",
    )
  ).rows;
  offices = (
    await client.query<FederalOffice>(`
      select
        a.id as agency_id,
        a.name as agency_name,
        lp.path || a.slug || '/' as canonical_path,
        fa.name as federal_name,
        fa.slug as federal_slug,
        page.path as published_path
      from public.agency a
      join public.federal_agency fa on fa.id = a.parent_federal_agency_id
      join public.location_path lp on lp.location_path_id = a.location_path_id
      left join public.page_path page
        on page.page_type = 'agency'
       and page.entity_kind = 'Agency'
       and page.entity_id = a.id
       and page.status = 'published'
      order by fa.slug, a.id
    `)
  ).rows;
} finally {
  await client.end();
}

test.beforeAll(() => {
  for (const path of [".env"]) {
    dotenv.config({ path, override: true, quiet: true });
  }
  process.env.DATABASE_URL = databaseUrl;
  expect(offices.length).toBeGreaterThan(0);
});

test("federal listing includes every root federal agency", async ({ page }) => {
  await page.goto("/federal/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Federal");
  // No federal agency list page is built, so no browse-all line shows.
  await expect(page.locator(".jump-browse")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("Browse all");
  await expect(page.locator("[data-jump-select] option")).toHaveCount(
    parents.length + 1,
  );
  for (const parent of parents) {
    await expect(
      page.locator(
        `[data-jump-select] option[value="/federal/${parent.slug}/"]`,
      ),
    ).toHaveText(parent.name);
  }
});

test("federal parents show every office and link each office with a published page", async ({
  page,
}) => {
  test.setTimeout(120_000);

  const officesByParent = new Map<string, FederalOffice[]>();
  for (const office of offices) {
    const linkedOffices = officesByParent.get(office.federal_slug) ?? [];
    linkedOffices.push(office);
    officesByParent.set(office.federal_slug, linkedOffices);
  }

  for (const [slug, linkedOffices] of officesByParent) {
    await page.goto(`/federal/${slug}/`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      linkedOffices[0].federal_name,
    );
    await expect(
      page
        .locator(".entity-metric-cell")
        .filter({
          has: page.getByText("Linked agency records", { exact: true }),
        })
        .locator(".ledger-value"),
    ).toHaveText(String(linkedOffices.length));
    const rows = page.locator(".record-table tbody tr");
    await expect(rows).toHaveCount(linkedOffices.length);
    for (const office of linkedOffices) {
      if (office.published_path) {
        await expect(
          rows.getByRole("link", { name: office.agency_name }),
        ).toHaveAttribute("href", office.published_path);
      } else {
        await expect(
          rows.getByRole("link", { name: office.agency_name }),
        ).toHaveCount(0);
        await expect(rows.getByText(office.agency_name)).toBeVisible();
      }
    }
  }
});

test("every federal office has a page", async ({ page }) => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query<{ agency_id: string }>(
      `select a.id as agency_id
       from public.agency a
       where a.parent_federal_agency_id is not null
         and not exists (
           select 1 from public.page_path page
           where page.page_type = 'agency'
             and page.entity_kind = 'Agency'
             and page.entity_id = a.id
             and page.status = 'published'
         )`,
    );
    expect(rows).toEqual([]);
  } finally {
    await client.end();
  }
  const office = offices.find((candidate) => candidate.published_path);
  expect(office).toBeDefined();
  expect((await page.goto(office!.published_path!))?.status()).toBe(200);
});
