import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import dotenv from "dotenv";
import { Client } from "pg";
import { buildSitemapLastmodMap } from "../../src/lib/sitemap-lastmod.js";
import { PAGE_SIZE } from "../../src/lib/pagination";

type LocationCounts = {
  agencies: number;
  civilCases: number;
  personnel: number;
  reports: number;
};

const locations = new Map<string, { coverage: LocationCounts }>();

const withClient = async <T>(run: (client: Client) => Promise<T>) => {
  const databaseUrl = process.env.DATABASE_URL;
  dotenv.config({ path: ".env", override: true, quiet: true });
  if (databaseUrl !== undefined) process.env.DATABASE_URL = databaseUrl;
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
};

test.beforeAll(async () => {
  const paths = ["/tx/", "/tx/dallas-county/", "/tx/dallas-county/irving/"];
  const rows = await withClient(
    async (client) =>
      (
        await client.query<{
          path: string;
          agency_count: number;
          civil_case_count: number;
          current_personnel_count: number;
          report_count: number;
        }>(
          `select l.path, l.agency_count, l.civil_case_count,
                  l.current_personnel_count, l.report_count
           from public.site_location_page l
           join public.page_path pp
             on pp.entity_kind = 'LocationPath'
            and pp.entity_id = l.location_path_id
            and pp.page_type = 'location'
            and pp.status = 'published'
           where l.path = any($1)`,
          [paths],
        )
      ).rows,
  );
  expect(rows.map((row) => row.path).sort()).toEqual([...paths].sort());
  for (const row of rows) {
    locations.set(row.path, {
      coverage: {
        agencies: row.agency_count,
        civilCases: row.civil_case_count,
        personnel: row.current_personnel_count,
        reports: row.report_count,
      },
    });
  }
});

const expectBreadcrumbs = async (
  page: Page,
  expected: { href?: string; label: string }[],
) => {
  const breadcrumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  const items = await breadcrumbs.getByRole("listitem").evaluateAll((nodes) =>
    nodes.map((node) => ({
      href: node.querySelector("a")?.getAttribute("href") || null,
      label: node.textContent?.trim() || "",
    })),
  );

  expect(items).toEqual(
    expected.map((item) => ({
      href: item.href ?? null,
      label: item.label,
    })),
  );
};

const statCell = (page: Page, regionName: string | RegExp, label: string) =>
  page
    .getByRole("region", { name: regionName })
    .locator(".stat-cell")
    .filter({ has: page.getByText(label, { exact: true }) });

const expectStatValue = async (
  page: Page,
  regionName: string | RegExp,
  label: string,
  expectedValue: string | RegExp,
) => {
  const cell = statCell(page, regionName, label);
  await expect(cell).toHaveCount(1);
  await expect(cell.locator(".ledger-value")).toHaveText(expectedValue);
};

const expectNoOldSurfaces = async (page: Page) => {
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByPlaceholder("Search this index")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Reports by month" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Look deeper by topic" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", {
      name: "Police contact and enforcement activity",
    }),
  ).toHaveCount(0);
  await expect(page.locator(".metric-value")).toHaveCount(0);
  await expect(page.locator(".sample-chart")).toHaveCount(0);
};

test.describe("civic index pages", () => {
  test("renders the state civic index as a merged stat band", async ({
    page,
  }) => {
    await page.goto("/tx/");

    await expectBreadcrumbs(page, [
      { label: "Home", href: "/" },
      { label: "Texas" },
    ]);
    await expect(
      page.getByRole("heading", { level: 1, name: "Texas", exact: true }),
    ).toBeVisible();
    const { coverage } = locations.get("/tx/")!;

    const region = "Texas coverage totals";
    await expectStatValue(
      page,
      region,
      "Agencies",
      coverage.agencies.toLocaleString("en-US"),
    );
    await expectStatValue(
      page,
      region,
      "Personnel",
      coverage.personnel.toLocaleString("en-US"),
    );
    await expectStatValue(page, region, "Reports", "1");
    await expectStatValue(
      page,
      region,
      "Civil Cases",
      coverage.civilCases.toLocaleString("en-US"),
    );
    await expectStatValue(page, region, "Counties", "254");

    // Reports and civil cases drill down; personnel is data, not a link.
    await expect(statCell(page, region, "Reports")).toHaveAttribute(
      "href",
      "/tx/reports/",
    );
    await expect(statCell(page, region, "Civil Cases")).toHaveAttribute(
      "href",
      "/tx/civil-cases/",
    );
    await expect(
      statCell(page, region, "Personnel").getByRole("link"),
    ).toHaveCount(0);

    // County jump + browse-all.
    await expect(page.locator("[data-jump-select] option")).toHaveCount(255);
    await expect(
      page.getByRole("link", { name: /Browse all 254 counties/ }),
    ).toHaveAttribute("href", "/tx/counties/");

    // Unavailable topics render a neutral "--", never hedging copy, and
    // carry a "Help collect this" contribution link with query context.
    for (const topic of [
      "Budget",
      "Liability Costs",
      "Fatal Force Incidents",
      "Outcomes by Income",
    ]) {
      const cell = page
        .locator(".topic-cell")
        .filter({ has: page.getByText(topic, { exact: true }) });
      await expect(cell).toHaveCount(1);
      await expect(cell.getByText("--", { exact: true })).toBeVisible();
      await expect(
        cell.getByRole("link", { name: "Help collect this →" }),
      ).toHaveAttribute(
        "href",
        /^\/volunteer\/\?source=%2Ftx%2F&scope=state&state=tx$/,
      );
    }
    await expect(page.getByText("Not yet collected")).toHaveCount(0);
    await expect(page.getByText("not on this site yet")).toHaveCount(0);

    await expectNoOldSurfaces(page);
  });

  test("renders administrative-area pages with the merged stat band", async ({
    page,
  }) => {
    await page.goto("/tx/dallas-county/");

    await expectBreadcrumbs(page, [
      { label: "Home", href: "/" },
      { label: "Texas", href: "/tx/" },
      { label: "Dallas County" },
    ]);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Dallas County",
        exact: true,
      }),
    ).toBeVisible();

    const region = "Dallas County coverage totals";
    await expectStatValue(page, region, "Agencies", /\d+/);
    await expectStatValue(page, region, "Places", /\d+/);
    await expect(
      page.getByRole("link", { name: /Browse all \d+ places/ }),
    ).toHaveAttribute("href", "/tx/dallas-county/places/");

    // State-level context stays on the state page.
    await expect(
      page.getByRole("heading", { name: /decertification law context/i }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /Officer licensing/ }),
    ).toHaveCount(0);

    await expectNoOldSurfaces(page);
  });

  test("renders place pages with an agency jump cell", async ({ page }) => {
    await page.goto("/tx/dallas-county/irving/");

    await expectBreadcrumbs(page, [
      { label: "Home", href: "/" },
      { label: "Texas", href: "/tx/" },
      { label: "Dallas County", href: "/tx/dallas-county/" },
      { label: "Irving" },
    ]);
    await expect(
      page.getByRole("heading", { level: 1, name: "Irving", exact: true }),
    ).toBeVisible();
    const { coverage } = locations.get("/tx/dallas-county/irving/")!;

    const region = "Irving coverage totals";
    await expectStatValue(page, region, "Agencies", "4");
    await expectStatValue(page, region, "Reports", "1");
    await expectStatValue(
      page,
      region,
      "Civil Cases",
      coverage.civilCases.toLocaleString("en-US"),
    );
    await expect(
      page.getByRole("link", { name: /Browse all 4 agencies/ }),
    ).toHaveAttribute("href", "/tx/dallas-county/irving/agencies/");

    await expectNoOldSurfaces(page);
  });
});

test.describe("routes follow published page_path rows", () => {
  test("an empty list route is not built", async ({ page }) => {
    const [row] = await withClient(
      async (client) =>
        (
          await client.query<{ path: string }>(
            `select l.path
             from public.site_location_page l
             where l.level = 'administrative_area'
               and not exists (
                 select 1 from public.page_path topic
                 where topic.path = l.path || 'civil-cases/'
                   and topic.status = 'published'
               )
             order by l.path
             limit 1`,
          )
        ).rows,
    );
    expect(row).toBeDefined();
    const response = await page.goto(`${row.path}civil-cases/`);
    expect(response?.status()).toBe(404);
  });

  test("a list route whose page_path row is aged out is not built", async ({
    page,
  }) => {
    const rows = await withClient(
      async (client) =>
        (
          await client.query<{ path: string }>(
            `select path from public.page_path
             where status = 'aged_out' and page_type in ('location', 'location_list', 'topic')
             order by path limit 3`,
          )
        ).rows,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const response = await page.goto(row.path);
      expect(response?.status(), row.path).toBe(404);
    }
  });

  test("the page/N/ past the last page is not built", async ({ page }) => {
    const [row] = await withClient(
      async (client) =>
        (
          await client.query<{ path: string; child_count: number }>(
            `select l.path, l.child_count
             from public.site_location_page l
             join public.page_path list_path
               on list_path.entity_kind = 'LocationPath'
              and list_path.entity_id = l.location_path_id
              and list_path.page_type = 'location_list'
              and list_path.status = 'published'
             where l.level = 'state' and l.child_count > $1
             order by l.child_count desc, l.path
             limit 1`,
            [PAGE_SIZE],
          )
        ).rows,
    );
    expect(row).toBeDefined();
    const lastPage = Math.ceil(row.child_count / PAGE_SIZE);
    expect(lastPage).toBeGreaterThan(1);
    const last = await page.goto(`${row.path}counties/page/${lastPage}/`);
    expect(last?.status()).toBe(200);
    const past = await page.goto(`${row.path}counties/page/${lastPage + 1}/`);
    expect(past?.status()).toBe(404);
  });

  test("each linked civil case count equals its list", async ({ page }) => {
    const [row] = await withClient(
      async (client) =>
        (
          await client.query<{ path: string; civil_case_count: number }>(
            `select l.path, l.civil_case_count
             from public.site_location_page l
             join public.page_path topic
               on topic.path = l.path || 'civil-cases/'
              and topic.status = 'published'
             where l.civil_case_count > 0
             order by l.civil_case_count desc, l.path
             limit 1`,
          )
        ).rows,
    );
    expect(row).toBeDefined();
    await page.goto(row.path);
    const cell = page
      .locator(".stat-cell")
      .filter({ has: page.getByText("Civil Cases", { exact: true }) });
    const href = await cell.getAttribute("href");
    expect(href).toBe(`${row.path}civil-cases/`);
    await expect(cell.locator(".ledger-value")).toHaveText(
      row.civil_case_count.toLocaleString("en-US"),
    );
    await page.goto(href!);
    await expect(page.locator(".list-count")).toContainText(
      `${row.civil_case_count.toLocaleString("en-US")} cases`,
    );
  });

  test("each linked report count equals its list", async ({ page }) => {
    const [row] = await withClient(
      async (client) =>
        (
          await client.query<{ path: string; report_count: number }>(
            `select l.path, l.report_count
             from public.site_location_page l
             join public.page_path topic
               on topic.path = l.path || 'reports/'
              and topic.page_type = 'topic'
              and topic.status = 'published'
             where l.report_count > 0
             order by l.report_count desc, l.path
             limit 1`,
          )
        ).rows,
    );
    expect(row).toBeDefined();
    await page.goto(row.path);
    const cell = page
      .locator(".stat-cell")
      .filter({ has: page.getByText("Reports", { exact: true }) });
    const href = await cell.getAttribute("href");
    expect(href).toBe(`${row.path}reports/`);
    await expect(cell.locator(".ledger-value")).toHaveText(
      row.report_count.toLocaleString("en-US"),
    );
    await page.goto(href!);
    await expect(page.locator(".report-archive-list a")).toHaveCount(
      row.report_count,
    );
  });

  test("each linked child location and agency count equals its list", async ({
    page,
  }) => {
    const rows = await withClient(
      async (client) =>
        (
          await client.query<{
            path: string;
            level: string;
            child_count: number;
          }>(
            `select distinct on (l.level) l.path, l.level, l.child_count
             from public.site_location_page l
             join public.page_path list_path
               on list_path.entity_kind = 'LocationPath'
              and list_path.entity_id = l.location_path_id
              and list_path.page_type = 'location_list'
              and list_path.status = 'published'
             where l.child_count > 0
             order by l.level, l.child_count desc, l.path`,
          )
        ).rows,
    );
    const listFor = {
      state: "counties",
      administrative_area: "places",
      place: "agencies",
    } as const;
    expect(rows.map((row) => row.level).sort()).toEqual([
      "administrative_area",
      "place",
      "state",
    ]);
    for (const row of rows) {
      const slug = listFor[row.level as keyof typeof listFor];
      await page.goto(row.path);
      const browse = page.locator(".jump-browse a");
      await expect(browse).toHaveAttribute("href", `${row.path}${slug}/`);
      await expect(browse).toContainText(
        `Browse all ${row.child_count.toLocaleString("en-US")} `,
      );
      await page.goto(`${row.path}${slug}/`);
      await expect(page.locator("main")).toContainText(
        `All ${row.child_count.toLocaleString("en-US")} `,
      );
    }
  });

  test("a report archive route exists exactly when its page_path row is published", async ({
    page,
  }) => {
    const rows = await withClient(
      async (client) =>
        (
          await client.query<{ path: string; status: string }>(
            `select path, status from public.page_path
             where page_type in ('topic', 'report_archive')
               and path ~ '/reports/'
               and (path ~ '/reports/$' or path ~ '/reports/[0-9]{4}/')
             order by path`,
          )
        ).rows,
    );
    expect(rows.some((row) => row.status === "published")).toBe(true);
    for (const row of rows.filter((r) => r.status === "published")) {
      const response = await page.goto(row.path);
      expect(response?.status(), row.path).toBe(200);
    }
    // A report in a place with no page_path rows builds no archive routes.
    const [unpublished] = await withClient(
      async (client) =>
        (
          await client.query<{ place_path: string }>(
            `select r.place_path
             from public.site_report_page r
             where not exists (
               select 1 from public.page_path pp
               where pp.path = r.place_path || 'reports/'
                 and pp.status = 'published'
             )
             limit 1`,
          )
        ).rows,
    );
    if (unpublished) {
      const response = await page.goto(`${unpublished.place_path}reports/`);
      expect(response?.status()).toBe(404);
    }
    for (const row of rows.filter((r) => r.status !== "published")) {
      const response = await page.goto(row.path);
      expect(response?.status(), row.path).toBe(404);
    }
  });
});

test.describe("home and record finder show reached rows only", () => {
  test("home placements with unreached coverage_links are hidden", async ({
    page,
  }) => {
    const { reached, unreached } = await withClient(async (client) => {
      const rows = (
        await client.query<{ url: string; published: boolean | null }>(
          `select link.url, reached.published
           from public.coverage_homepage_placements placement
           join public.coverage_links link on link.id = placement.coverage_link_id
           left join public.reached_record reached
             on reached.table_name = 'public.coverage_links'
            and reached.row_id = placement.coverage_link_id
           where placement.window_id = (
             select id from public.coverage_homepage_windows
             order by window_end desc limit 1
           )
             and placement.position <= (
               select placement_count from public.coverage_homepage_windows
               order by window_end desc limit 1
             )`,
        )
      ).rows;
      return {
        reached: rows.filter((row) => row.published),
        unreached: rows.filter((row) => !row.published),
      };
    });
    await page.goto("/");
    // Each home news item is an li with an a[data-news-title] whose href is
    // the coverage link's url.
    await expect(page.locator("[data-news-list] > li")).toHaveCount(
      reached.length,
    );
    for (const row of unreached) {
      await expect(
        page.locator(`[data-news-title][href="${row.url}"]`),
      ).toHaveCount(0);
    }
    for (const row of reached) {
      await expect(
        page.locator(`[data-news-title][href="${row.url}"]`),
      ).toHaveCount(1);
    }
  });

  test("/find-records/data.json holds reached rows only", async ({
    request,
  }) => {
    const response = await request.get("/find-records/data.json");
    expect(response.status()).toBe(200);
    const groups = (await response.json()) as {
      type: string;
      results: { href: string }[];
    }[];
    const published = await withClient(
      async (client) =>
        new Set(
          (
            await client.query<{ path: string }>(
              `select path from public.page_path
               where status = 'published'
                 and page_type in ('location', 'agency', 'federal_agency')`,
            )
          ).rows.map((row) => row.path),
        ),
    );
    const hrefs = groups.flatMap((group) =>
      group.results.map((result) => result.href),
    );
    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.filter((href) => !published.has(href))).toEqual([]);
  });

  test("sitemap lastmod comes from published page_path rows", async () => {
    const rows = await withClient(
      async (client) =>
        (
          await client.query<{
            path: string;
            status: string;
            lastmod: Date | null;
          }>(
            `select distinct on (path) path, status, lastmod
             from public.page_path
             where page_type in ('location', 'agency', 'civil_case')
             order by path, status
             limit 5000`,
          )
        ).rows,
    );
    const map = await buildSitemapLastmodMap();
    const published = rows.filter((row) => row.status === "published");
    expect(published.length).toBeGreaterThan(0);
    // A state path takes the latest lastmod of its rows, so only non-state
    // paths must equal their own row.
    for (const row of published.filter((r) => r.path.split("/").length > 3)) {
      expect(map.get(row.path)?.getTime(), row.path).toBe(
        row.lastmod?.getTime(),
      );
    }
    for (const row of rows.filter((r) => r.status === "aged_out")) {
      expect(map.has(row.path), row.path).toBe(false);
    }
  });
});
