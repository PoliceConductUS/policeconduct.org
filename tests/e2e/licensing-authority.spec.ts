import { expect, test } from "./page-fixture";
import dotenv from "dotenv";
import { Client } from "pg";

let client: Client;
test.beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  for (const path of [".env"]) {
    dotenv.config({ path, override: true, quiet: true });
  }
  if (databaseUrl !== undefined) process.env.DATABASE_URL = databaseUrl;
  client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});
test.afterAll(async () => {
  await client.end();
});

test("state authority resolves its identity, summaries and license action details", async ({
  page,
}) => {
  const {
    rows: [authority],
  } = await client.query(
    `select la.*, lp.display_name from licensing_authority la join location_path lp using (location_path_id) where lp.path = '/mn/'`,
  );
  expect(authority).toBeTruthy();
  await page.goto("/mn/licensing-authority/", {
    waitUntil: "domcontentloaded",
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    authority.name,
  );
  await expect(
    page.getByRole("link", { name: "Official website" }),
  ).toHaveAttribute("href", authority.website);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/mn\/licensing-authority\/$/,
  );
  await expect(
    page
      .getByRole("navigation", { name: "Breadcrumb" })
      .getByRole("link", { name: authority.display_name }),
  ).toHaveAttribute("href", "/mn/");
  await expect(
    page.getByRole("heading", { name: "Licenses", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "License action details", exact: true }),
  ).toBeVisible();
  // The authority's license actions with a case number, document or decision
  // detail, each listed once however many of the person's licenses it is on.
  const { rows: actionDetails } = await client.query(
    `select a.*, person_page.path as person_path
     from site_licensing_authority_license_action a
     left join page_path person_page on person_page.entity_kind = 'Personnel'
       and person_page.entity_id = a.personnel_id
       and person_page.page_type = 'personnel'
       and person_page.status = 'published'
     where a.licensing_authority_id = $1
     order by a.id`,
    [authority.id],
  );
  const { rows: detailed } = await client.query(
    `select count(*)::int as total,
       count(distinct (l.personnel_id, a.action, a.action_date, a.end_date,
         a.case_number, a.document_url, a.allegation, a.violation, a.finding,
         a.chief_action, a.sanction))::int as once
     from license_action a
     join license l on l.id = a.license_id
     join authority_license al on al.id = l.authority_license_id
     where al.licensing_authority_id = $1 and a.case_number is not null`,
    [authority.id],
  );
  // Minnesota writes a license action on each license the person holds.
  expect(detailed[0].total).toBeGreaterThan(detailed[0].once);
  expect(
    actionDetails.filter((record) => record.case_number !== null),
  ).toHaveLength(detailed[0].once);
  expect(actionDetails.length).toBeGreaterThan(0);
  await expect(page.locator("[data-action-detail-id]")).toHaveCount(
    actionDetails.length,
  );
  // These server-rendered records are complete once the count matches. Read
  // them together to avoid two browser round trips per license action.
  const renderedRecords = await page
    .locator("[data-action-detail-id]")
    .evaluateAll((rows) =>
      rows.map((row) => ({
        id: row.getAttribute("data-action-detail-id"),
        href: row.querySelector("h3 a")?.getAttribute("href"),
        text: row.textContent ?? "",
      })),
    );
  const recordsById = new Map(renderedRecords.map((row) => [row.id, row]));
  expect(recordsById.size).toBe(actionDetails.length);
  for (const record of actionDetails) {
    const row = recordsById.get(record.id);
    expect(row, `license action ${record.id}`).toBeDefined();
    expect(row!.href ?? null).toBe(record.person_path);
    expect(row!.text.replace(/\s+/g, " ").trim()).toContain(
      record.action.replace(/\s+/g, " ").trim(),
    );
  }
  await expect(
    page.getByRole("heading", { level: 2, name: /Education|Training/ }),
  ).toHaveCount(0);
});

test("an authority route exists exactly when its page_path row is published", async ({
  page,
}) => {
  const { rows: pages } = await client.query(
    `select page.path, page.status from page_path page
     where page.page_type = 'licensing_authority'
       and page.entity_kind = 'LicensingAuthority'
     order by page.path`,
  );
  expect(pages.length).toBeGreaterThan(0);
  const { rows: views } = await client.query(
    `select path from site_licensing_authority_page order by path`,
  );
  expect(views.map((row) => row.path)).toEqual(pages.map((row) => row.path));
  for (const row of pages) {
    const response = await page.goto(row.path, {
      waitUntil: "domcontentloaded",
    });
    expect(response?.status(), row.path).toBe(
      row.status === "published" ? 200 : 404,
    );
  }
});

test("a person in an authority's license action list links only when published", async ({
  page,
}) => {
  const { rows } = await client.query(
    `select a.id, person_page.path as person_path
     from site_licensing_authority_license_action a
     join page_path authority_page on authority_page.entity_kind = 'LicensingAuthority'
       and authority_page.entity_id = a.licensing_authority_id
       and authority_page.page_type = 'licensing_authority'
       and authority_page.status = 'published'
     left join page_path person_page on person_page.entity_kind = 'Personnel'
       and person_page.entity_id = a.personnel_id
       and person_page.page_type = 'personnel'
       and person_page.status = 'published'
     where authority_page.path = '/mn/licensing-authority/'
     order by a.id`,
  );
  expect(rows.some((row) => row.person_path)).toBe(true);
  expect(rows.some((row) => !row.person_path)).toBe(true);
  await page.goto("/mn/licensing-authority/", {
    waitUntil: "domcontentloaded",
  });
  const rendered = new Map(
    (
      await page
        .locator("[data-action-detail-id]")
        .evaluateAll((els) =>
          els.map((el) => [
            el.getAttribute("data-action-detail-id"),
            el.querySelector("h3 a")?.getAttribute("href") ?? null,
          ]),
        )
    ).map(([id, href]) => [id, href]),
  );
  expect(rendered.size).toBe(rows.length);
  for (const row of rows) {
    expect(rendered.get(row.id), row.id).toBe(row.person_path);
  }
});

test("state and personnel authority labels link internally", async ({
  page,
}) => {
  await page.goto("/tx/");
  await expect(
    page.getByRole("link", { name: "Licensing authority", exact: true }),
  ).toHaveAttribute("href", "/tx/licensing-authority/");
  const {
    rows: [person],
  } = await client.query(
    `select p.slug from license l join personnel p on p.id = l.personnel_id join authority_license al on al.id = l.authority_license_id join licensing_authority la on la.id = al.licensing_authority_id join location_path lp on lp.location_path_id = la.location_path_id where lp.path = '/mn/' order by p.id limit 1`,
  );
  expect(person).toBeTruthy();
  await page.goto(`/personnel/${person.slug}/`);
  await expect(
    page
      .locator('.personnel-license-card a[href="/mn/licensing-authority/"]')
      .first(),
  ).toBeVisible();
});

test("Texas has recorded license action summaries", async ({ page }) => {
  await page.goto("/tx/licensing-authority/");
  await expect(
    page.getByRole("heading", { name: "License actions", exact: true }),
  ).toBeVisible();
  const { rows: actions } = await client.query(
    `select a.action, count(*)::int as count from license_action a join license l on l.id = a.license_id join authority_license al on al.id = l.authority_license_id join licensing_authority la on la.id = al.licensing_authority_id join location_path lp on lp.location_path_id = la.location_path_id where lp.path = '/tx/' group by a.action`,
  );
  expect(actions.length).toBeGreaterThan(0);
  for (const action of actions) {
    const row = page
      .getByRole("region", { name: "License actions", exact: true })
      .getByRole("row")
      .filter({
        has: page.getByRole("cell", { name: action.action, exact: true }),
      });
    await expect(row.getByRole("cell").nth(1)).toHaveText(
      action.count.toLocaleString("en-US"),
    );
  }
});

test("an authority with no page_path row has no route", async ({ page }) => {
  const {
    rows: [authority],
  } = await client.query(
    `select lp.path from licensing_authority la
     join location_path lp on lp.location_path_id = la.location_path_id
     where not exists (
       select 1 from page_path page
       where page.entity_kind = 'LicensingAuthority'
         and page.entity_id = la.id
         and page.page_type = 'licensing_authority')
     order by lp.path limit 1`,
  );
  expect(authority).toBeTruthy();
  const response = await page.goto(`${authority.path}licensing-authority/`);
  expect(response?.status()).toBe(404);
});

test("license action details browse ten records locally and search the entire collection", async ({
  page,
}) => {
  await page.goto("/mn/licensing-authority/", {
    waitUntil: "domcontentloaded",
  });
  const url = page.url();
  const records = page.locator("[data-action-detail-id]");
  const allIds = await records.evaluateAll((rows) =>
    rows.map((row) => row.getAttribute("data-action-detail-id")),
  );
  expect(allIds.length).toBeGreaterThan(10);
  // Exhaustive keyboard pagination scales with the corpus (currently 54 pages).
  // Keep every record assertion and allow traced browser actions per page.
  test.setTimeout(60_000 + Math.ceil(allIds.length / 10) * 3_000);
  const visible = page.locator("[data-action-detail-id]:visible");
  await expect(visible).toHaveCount(10);
  const status = page
    .getByRole("region", { name: "License action details", exact: true })
    .getByRole("status");
  await expect(status).toHaveText(`Showing 1–10 of ${allIds.length} records`);
  const previous = page.getByRole("button", { name: "Previous", exact: true });
  const next = page.getByRole("button", { name: "Next", exact: true });
  await expect(previous).toHaveAttribute("aria-disabled", "true");
  const seen: (string | null)[] = [];
  while (true) {
    seen.push(
      ...(await visible.evaluateAll((rows) =>
        rows.map((row) => row.getAttribute("data-action-detail-id")),
      )),
    );
    if ((await next.getAttribute("aria-disabled")) === "true") break;
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(next).toBeFocused();
  }
  expect(seen).toEqual(allIds);
  await expect(status).toHaveText(
    `Showing ${Math.floor((allIds.length - 1) / 10) * 10 + 1}–${allIds.length} of ${allIds.length} records`,
  );
  await next.press("Enter");
  await expect(status).toContainText(`–${allIds.length} of`);
  await previous.press("Enter");
  await expect(previous).toBeFocused();
  const search = page.getByRole("searchbox", {
    name: "Search by person or case number",
  });
  const last = records.last();
  const name = await last.locator("h3").innerText();
  await search.fill(name.toUpperCase());
  await expect(last).toBeVisible();
  await expect(previous).toHaveAttribute("aria-disabled", "true");
  await expect(status).toContainText("Showing 1–");
  const caseNumber = await last
    .locator("dt")
    .filter({ hasText: /^Case number$/ })
    .evaluate((dt) => dt.nextElementSibling!.textContent!);
  await search.fill(caseNumber.toLowerCase());
  await expect(last).toBeVisible();
  await search.fill("no-such-person-or-case");
  await expect(visible).toHaveCount(0);
  await expect(status).toHaveText("No matching records.");
  await expect(previous).toHaveAttribute("aria-disabled", "true");
  await expect(next).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(visible).toHaveCount(10);
  await expect(status).toHaveText(`Showing 1–10 of ${allIds.length} records`);
  await expect(next).toHaveAttribute("aria-disabled", "false");
  expect(page.url()).toBe(url);
  const nav = page.getByRole("navigation", { name: "Authority records" });
  for (const link of await nav.getByRole("link").all()) {
    const href = await link.getAttribute("href");
    await expect(page.locator(href!)).toBeVisible();
  }
  await expect(
    nav.getByRole("link", { name: "License action details", exact: true }),
  ).toHaveAttribute("href", "#action-detail-heading");
});

test("without JavaScript every compact license action summary remains accessible", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
  });
  const page = await context.newPage();
  try {
    await page.goto("/mn/licensing-authority/", {
      waitUntil: "domcontentloaded",
    });
    const all = page.locator("[data-action-detail-id]");
    expect(await all.count()).toBeGreaterThan(10);
    await expect(page.locator("[data-action-detail-id]:visible")).toHaveCount(
      await all.count(),
    );
    await expect(page.getByRole("searchbox")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Next", exact: true }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("license action allegations are visible with details closed and sources open in a new tab", async ({
  page,
}) => {
  const {
    rows: [record],
  } = await client.query(
    `select a.id, a.case_number, a.allegation
     from site_licensing_authority_license_action a
     join licensing_authority la on la.id = a.licensing_authority_id
     join location_path lp on lp.location_path_id = la.location_path_id
     where lp.path = '/mn/' and a.allegation is not null
       and a.case_number is not null and a.document_url is not null
     order by a.action_date desc nulls last, a.id limit 1`,
  );
  expect(record).toBeTruthy();
  await page.goto("/mn/licensing-authority/");
  await page
    .getByRole("searchbox", { name: "Search by person or case number" })
    .fill(record.case_number);
  const row = page.locator(`[data-action-detail-id="${record.id}"]`);
  await expect(row.locator("details[open]")).toHaveCount(0);
  await expect(row.locator(".action-detail-allegation dd")).toBeVisible();
  await expect(row.locator(".action-detail-allegation dd")).toHaveText(
    record.allegation,
  );
  const source = row.getByRole("link", { name: "Source document" });
  await expect(source).not.toBeVisible();
  await row.locator("summary").click();
  await expect(source).toBeVisible();
  await expect(source).toHaveAttribute("target", "_blank");
});
