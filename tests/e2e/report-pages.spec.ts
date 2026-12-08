import { expect, test } from "./page-fixture";
import dotenv from "dotenv";
import { Client } from "pg";

// These specs exercise the align-report-pages parity work: the report
// detail page (src/pages/.../reports/.../[slug]/index.astro +
// src/lib/report-detail.ts) and the agency personnel report-count fix
// (src/lib/data/agency-detail.ts). Both need real dev-data fixtures rather
// than mocked routes, so this file looks the fixtures up live from the dev
// database (DATABASE_URL) instead of hardcoding slugs/paths that would go
// stale the moment the seed data is regenerated. See
// openspec/changes/align-report-pages/ for the requirements these assert.

type ReportFixture = {
  path: string;
};

type PersonnelFixture = {
  agencyPersonnelPath: string;
  officerName: string;
  reportCount: number;
};

let reportFixture: ReportFixture | null = null;
let personnelFixture: PersonnelFixture | null = null;

test.beforeAll(async () => {
  const configuredDatabaseUrl = process.env.DATABASE_URL;
  for (const path of [".env"])
    dotenv.config({ path, override: true, quiet: true });
  if (configuredDatabaseUrl !== undefined)
    process.env.DATABASE_URL = configuredDatabaseUrl;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for report-pages fixtures.");
  }

  const client = new Client({ connectionString: databaseUrl });
  try {
    await client.connect();

    // A report whose officers carry rating data (so the "no rating badges"
    // assertion is meaningful, not vacuous), found by its published page_path
    // row.
    const reportRow = (
      await client.query(`
        select report_path.path
        from public.reviews r
        join public.page_path report_path
          on report_path.page_type = 'report'
         and report_path.entity_kind = 'Review'
         and report_path.entity_id = r.id
         and report_path.status = 'published'
        join public.review_personnel ro on ro.review_id = r.id
        where ro.rating_overall is not null
          and r.charges is null and r.case_number is null and r.setting is null
          and r.how_felt is null
        group by r.id, report_path.path
        order by r.slug
        limit 1
      `)
    ).rows[0] as { path: string } | undefined;

    if (reportRow) {
      reportFixture = { path: reportRow.path };
    }

    // The smallest agency with a report-linked person keeps the full-roster
    // page fast. Compare its displayed count to the real relationship rows.
    const personnelRow = (
      await client.query(`
        select
          bpp.path as agency_path,
          o.first_name,
          o.last_name,
          (select count(distinct rp.review_id) from public.review_personnel rp
            join public.agency_personnel ap on ap.id = rp.agency_personnel_id
            where ap.personnel_id = o.id) as report_count
        from public.review_personnel ro
        join public.agency_personnel ao on ao.id = ro.agency_personnel_id
        join public.agency a on a.id = ao.agency_id
        join public.personnel o on o.id = ao.personnel_id
        join public.page_path bpp
          on bpp.page_type = 'agency'
           and bpp.entity_kind = 'Agency'
           and bpp.entity_id = a.id
           and bpp.status = 'published'
        join (
          select agency_id, count(*) as officer_count
          from public.agency_personnel
          group by agency_id
        ) sizes on sizes.agency_id = a.id
        group by bpp.path, o.first_name, o.last_name, o.id, sizes.officer_count, a.id
        order by sizes.officer_count asc, a.id asc, o.id asc
        limit 1
      `)
    ).rows[0] as
      | {
          agency_path: string;
          first_name: string | null;
          last_name: string | null;
          report_count: string;
        }
      | undefined;

    if (personnelRow) {
      const officerName = [personnelRow.last_name, personnelRow.first_name]
        .filter(Boolean)
        .join(", ");
      personnelFixture = {
        agencyPersonnelPath: `${personnelRow.agency_path}personnel/`,
        officerName,
        reportCount: Number(personnelRow.report_count),
      };
    }

    if (!reportRow || !personnelRow) {
      throw new Error(
        "Required rated report and report-linked personnel fixtures are unavailable.",
      );
    }
  } finally {
    await client.end().catch(() => {});
  }
});

test.describe("report detail page", () => {
  test('renders the factual account under "What happened"', async ({
    page,
  }) => {
    await page.goto(reportFixture!.path);

    await expect(
      page.getByRole("heading", { name: "What happened" }),
    ).toBeVisible();
  });

  test("renders fact-list rows only for present fields", async ({ page }) => {
    await page.goto(reportFixture!.path);

    const factList = page.locator(".fact-list");

    // Always-present required facts render.
    await expect(
      factList.locator("dt").filter({ hasText: "Incident date" }),
    ).toHaveCount(1);
    // The database records no single report agency, so none is shown.
    await expect(
      factList.locator("dt").filter({ hasText: "Agency" }),
    ).toHaveCount(0);

    // Known-absent optional facts (this dev fixture has no stored charges,
    // case number, or setting) render no row at all -- no placeholder, no
    // fabricated content.
    await expect(
      factList.locator("dt").filter({ hasText: "Charges" }),
    ).toHaveCount(0);
    await expect(
      factList.locator("dt").filter({ hasText: "Case number" }),
    ).toHaveCount(0);
    await expect(
      factList.locator("dt").filter({ hasText: "Setting" }),
    ).toHaveCount(0);
  });

  test("never renders per-officer ratings or rating badges", async ({
    page,
  }) => {
    await page.goto(reportFixture!.path);

    // This fixture's officers have non-null review_personnel.rating_overall values (see the
    // beforeAll query), so this is a real assertion that rating data is
    // suppressed, not a vacuous pass.
    await expect(page.locator(".rating-badge")).toHaveCount(0);
  });

  test("never renders reporter identity strings", async ({ page }) => {
    await page.goto(reportFixture!.path);

    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toMatch(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
    await expect(page.getByText(/reporter/i)).toHaveCount(0);
  });

  test('omits the "How it felt" section when there is no stored feelings content', async ({
    page,
  }) => {
    await page.goto(reportFixture!.path);

    // This dev fixture has no stored feelings text; the labeled subjective
    // section must not render at all in that case.
    await expect(
      page.getByRole("heading", { name: "How it felt" }),
    ).toHaveCount(0);
  });
});

test.describe("agency personnel report counts", () => {
  test("shows a non-zero live report count for an officer with linked reports", async ({
    page,
  }) => {
    await page.goto(personnelFixture!.agencyPersonnelPath);

    const row = page.locator("[data-roster-item]").filter({
      has: page.getByRole("link", { name: personnelFixture!.officerName }),
    });
    await expect(row).toHaveCount(1);

    expect(personnelFixture!.reportCount).toBeGreaterThan(0);
    await expect(row.locator(".roster-meta")).toContainText(
      `${personnelFixture!.reportCount} report${personnelFixture!.reportCount === 1 ? "" : "s"}`,
    );
  });
});

test("report case relationships render current case titles and internal links", async ({
  page,
}) => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query(`
      select c.title, case_path.path as case_path, report_path.path as report_path
      from public.review_links l
      join public.civil_cases c on c.id = l.civil_case_id
      join public.page_path report_path
        on report_path.page_type = 'report'
       and report_path.entity_kind = 'Review'
       and report_path.entity_id = l.review_id
       and report_path.status = 'published'
      join public.page_path case_path
        on case_path.page_type = 'civil_case'
       and case_path.entity_kind = 'CivilCase'
       and case_path.entity_id = c.id
       and case_path.status = 'published'
      order by l.id
    `);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      await page.goto(row.report_path);
      const link = page.locator(`article a[href="${row.case_path}"]`);
      await expect(link).toHaveText(row.title);
      await expect(link).not.toHaveAttribute("target", "_blank");
      await expect(link).not.toHaveAttribute("rel", /noopener|noreferrer/);
      expect(
        await link.evaluate(
          (element) => getComputedStyle(element, "::after").content,
        ),
      ).toMatch(/^(none|normal|"")$/);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${row.case_path}$`));
      await expect(page.locator("h1")).toContainText(row.title);
    }
  } finally {
    await client.end();
  }
});

// Each related row is a link exactly when its own page_path row is published
// and text otherwise. The expected side comes from page_path alone.
test.describe("report pages follow page_path", () => {
  test("a report page exists exactly when its page_path row is published", async ({
    page,
  }) => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      const { rows } = await client.query<{
        path: string;
        published: boolean;
      }>(`
        select
          v.place_path || 'reports/' || v.year || '/' || v.month || '/' || v.day || '/' || v.slug || '/' as path,
          exists (
            select 1 from public.page_path p
            where p.page_type = 'report' and p.entity_kind = 'Review'
              and p.entity_id = v.review_id and p.status = 'published'
          ) as published
        from public.site_report_page v
        order by 1
      `);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const response = await page.goto(row.path);
        expect(response?.status(), row.path).toBe(row.published ? 200 : 404);
      }
    } finally {
      await client.end();
    }
  });

  test("a report at a place with no page_path row keeps its stored path and shows the place as text", async ({
    page,
  }) => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      const { rows } = await client.query<{
        report_path: string;
        place_name: string;
        place_path: string;
        place_published: boolean;
      }>(`
        select report_path.path as report_path, v.place_name, v.place_path,
          exists (
            select 1 from public.page_path p
            join public.location_path lp on lp.location_path_id = p.entity_id
            where p.page_type = 'location' and p.entity_kind = 'LocationPath'
              and p.status = 'published' and lp.path = v.place_path
          ) as place_published
        from public.site_report_page v
        join public.page_path report_path
          on report_path.page_type = 'report'
         and report_path.entity_kind = 'Review'
         and report_path.entity_id = v.review_id
         and report_path.status = 'published'
        order by place_published, report_path.path
      `);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.report_path.startsWith(row.place_path)).toBe(true);
        await page.goto(row.report_path);
        const crumbs = page.getByLabel("Breadcrumb");
        const placeLink = crumbs.getByRole("link", {
          name: row.place_name,
          exact: true,
        });
        await expect(placeLink).toHaveCount(row.place_published ? 1 : 0);
        await expect(crumbs).toContainText(row.place_name);
      }
    } finally {
      await client.end();
    }
  });

  test("an unreached officer on a report renders as text", async ({ page }) => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      const { rows } = await client.query<{
        report_path: string;
        full_name: string;
        personnel_published: boolean;
        agency_name: string;
        agency_published: boolean;
      }>(`
        select report_path.path as report_path,
          concat_ws(' ', v.first_name, v.last_name, v.suffix) as full_name,
          v.agency_name,
          exists (
            select 1 from public.page_path p
            where p.page_type = 'personnel' and p.entity_kind = 'Personnel'
              and p.entity_id = v.personnel_id and p.status = 'published'
          ) as personnel_published,
          exists (
            select 1 from public.page_path p
            where p.page_type = 'agency' and p.entity_kind = 'Agency'
              and p.entity_id = v.agency_id and p.status = 'published'
          ) as agency_published
        from public.site_report_personnel v
        join public.page_path report_path
          on report_path.page_type = 'report'
         and report_path.entity_kind = 'Review'
         and report_path.entity_id = v.review_id
         and report_path.status = 'published'
        order by report_path.path, full_name
      `);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        await page.goto(row.report_path);
        const article = page.locator("article");
        expect(
          (await article
            .getByRole("link", { name: row.full_name, exact: true })
            .count()) > 0,
          row.full_name,
        ).toBe(row.personnel_published);
        await expect(article).toContainText(row.full_name);
        expect(
          (await article
            .getByRole("link", { name: row.agency_name, exact: true })
            .count()) > 0,
          row.agency_name,
        ).toBe(row.agency_published);
      }
    } finally {
      await client.end();
    }
  });

  test("a report's case link is text when the case is not published", async ({
    page,
  }) => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      const { rows } = await client.query<{
        report_path: string;
        title: string;
        case_published: boolean;
      }>(`
        select report_path.path as report_path, c.title,
          exists (
            select 1 from public.page_path p
            where p.page_type = 'civil_case' and p.entity_kind = 'CivilCase'
              and p.entity_id = c.id and p.status = 'published'
          ) as case_published
        from public.review_links l
        join public.civil_cases c on c.id = l.civil_case_id
        join public.page_path report_path
          on report_path.page_type = 'report'
         and report_path.entity_kind = 'Review'
         and report_path.entity_id = l.review_id
         and report_path.status = 'published'
        order by case_published, l.id
      `);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        await page.goto(row.report_path);
        const article = page.locator("article");
        await expect(article).toContainText(row.title);
        await expect(
          article.getByRole("link", { name: row.title, exact: true }),
        ).toHaveCount(row.case_published ? 1 : 0);
      }
    } finally {
      await client.end();
    }
  });
});

test("Reports Over Time counts the listed reports by incident year", async ({
  page,
}) => {
  await page.goto("/tx/reports/");
  const chart = page.getByRole("group", { name: "Reports over time chart" });
  await expect(chart).toBeVisible();
  const values = await chart.locator(".measure-value").allTextContents();
  expect(values.length).toBeGreaterThan(0);
  expect(values.every((value) => /^\d[\d,]*$/.test(value))).toBe(true);
  const listed = await page
    .locator('a[href*="/reports/"]')
    .evaluateAll(
      (links) =>
        new Set(
          links
            .map((link) => link.getAttribute("href") || "")
            .filter((href) =>
              /\/reports\/\d{4}\/\d{2}\/\d{2}\/[^/]+\/$/.test(href),
            ),
        ).size,
    );
  const total = values.reduce(
    (sum, value) => sum + Number(value.replace(/,/g, "")),
    0,
  );
  expect(total).toBe(listed);
});
