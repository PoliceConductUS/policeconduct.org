import { expect, test, type Locator, type Page } from "./page-fixture";
import dotenv from "dotenv";

// The tests read DATABASE_URL. A value already in the environment stays.
dotenv.config({ path: ".env", quiet: true });

test.describe("civil cases", () => {
  test("lists civil cases sorted by filing date", async ({ page }) => {
    await page.goto("/civil-cases/");

    await expect(
      page.getByRole("heading", { name: "Civil cases" }),
    ).toBeVisible();

    const records = page.locator(".profile-record");
    const recordCount = await records.count();
    expect(recordCount).toBeGreaterThan(0);

    const dates: number[] = [];
    const datesToCheck = Math.min(recordCount, 5);
    for (let index = 0; index < datesToCheck; index += 1) {
      const dateText = await records
        .nth(index)
        .locator(".profile-record-meta span")
        .first()
        .innerText();
      const timestamp = new Date(dateText).getTime();
      expect(Number.isNaN(timestamp)).toBe(false);
      dates.push(timestamp);
    }

    for (let index = 1; index < dates.length; index += 1) {
      expect(dates[index]).toBeLessThanOrEqual(dates[index - 1]);
    }
  });

  test("uses civil case breadcrumbs on case detail pages", async ({ page }) => {
    await page.goto("/civil-cases/");

    const firstCaseLink = page.locator(".profile-record-title a").first();
    const firstCaseTitle = await firstCaseLink.innerText();
    await firstCaseLink.click();

    const breadcrumb = page.getByLabel("Breadcrumb");
    await expect(breadcrumb.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(
      breadcrumb.getByRole("link", { name: "Civil cases" }),
    ).toBeVisible();
    await expect(breadcrumb).toContainText(firstCaseTitle);
    await expect(breadcrumb).not.toContainText("Location");
  });
});

// A case page exists, and the case is listed, exactly when its civil_case
// page_path row is published. A person or agency on a case page is a link
// exactly when its own page_path row is published, and text otherwise.
test.describe("civil cases follow page_path", () => {
  test("/civil-cases/ lists reached cases only", async ({ page }) => {
    const { Client } = await import("pg");
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      const { rows } = await client.query<{
        path: string;
        published: boolean;
      }>(`
        select '/civil-cases/' || v.slug || '/' as path,
          exists (
            select 1 from public.page_path p
            where p.page_type = 'civil_case' and p.entity_kind = 'CivilCase'
              and p.entity_id = v.civil_case_id and p.status = 'published'
          ) as published
        from public.site_civil_case_page v
        order by published, path
      `);
      const publishedCount = rows.filter((row) => row.published).length;
      expect(publishedCount).toBeGreaterThan(0);

      await page.goto("/civil-cases/");
      const listed = await page
        .locator(".profile-record-title a")
        .evaluateAll((links) =>
          links.map((link) => link.getAttribute("href") || ""),
        );
      expect(listed.length).toBe(Math.min(25, publishedCount));
      const published = new Set(
        rows.filter((row) => row.published).map((row) => row.path),
      );
      for (const href of listed) {
        expect(published.has(href), href).toBe(true);
      }

      // The last page number and its row count follow from the published
      // count, and the page after it is not built.
      const lastPage = Math.ceil(publishedCount / 25);
      if (lastPage > 1) {
        await page.goto(`/civil-cases/page/${lastPage}/`);
        await expect(page.locator(".profile-record-title a")).toHaveCount(
          publishedCount - 25 * (lastPage - 1),
        );
      }
      const beyond = await page.goto(`/civil-cases/page/${lastPage + 1}/`);
      expect(beyond?.status()).toBe(404);

      // An unpublished case has no page; the first unpublished row (if any)
      // and the first published row are checked.
      const unpublished = rows.find((row) => !row.published);
      if (unpublished) {
        const response = await page.goto(unpublished.path);
        expect(response?.status()).toBe(404);
      }
      const response = await page.goto(rows.find((row) => row.published)!.path);
      expect(response?.status()).toBe(200);
    } finally {
      await client.end();
    }
  });

  test("an unreached officer or agency on a civil-case page renders as text", async ({
    page,
  }) => {
    const { Client } = await import("pg");
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      // Cases with an unreached person or agency come first, then a few
      // ordinary cases, so the page cost stays well under the test budget.
      const { rows } = await client.query<{
        case_path: string;
        kind: "personnel" | "agency";
        name: string;
        published: boolean;
      }>(`
        with parties as (
          select distinct v.civil_case_id, v.civil_case_path as case_path,
            'personnel' as kind,
            concat_ws(' ', v.first_name, v.last_name) as name,
            exists (
              select 1 from public.page_path p
              where p.page_type = 'personnel' and p.entity_kind = 'Personnel'
                and p.entity_id = v.personnel_id and p.status = 'published'
            ) as published
          from public.site_civil_case_personnel v
          join public.page_path case_path
            on case_path.page_type = 'civil_case'
           and case_path.entity_kind = 'CivilCase'
           and case_path.entity_id = v.civil_case_id
           and case_path.status = 'published'
          union
          select distinct v.civil_case_id, v.civil_case_path, 'agency',
            v.agency_name,
            exists (
              select 1 from public.page_path p
              where p.page_type = 'agency' and p.entity_kind = 'Agency'
                and p.entity_id = v.agency_id and p.status = 'published'
            )
          from public.site_civil_case_personnel v
          join public.page_path case_path
            on case_path.page_type = 'civil_case'
           and case_path.entity_kind = 'CivilCase'
           and case_path.entity_id = v.civil_case_id
           and case_path.status = 'published'
        ),
        chosen as (
          select civil_case_id from parties
          group by civil_case_id
          order by bool_or(not published) desc, civil_case_id
          limit 10
        )
        select p.case_path, p.kind, p.name, p.published
        from parties p
        join chosen using (civil_case_id)
        order by p.case_path, p.kind, p.name
      `);
      expect(rows.length).toBeGreaterThan(0);
      const byCase = new Map<string, typeof rows>();
      for (const row of rows) {
        byCase.set(row.case_path, [...(byCase.get(row.case_path) ?? []), row]);
      }
      for (const [casePath, parties] of byCase) {
        await page.goto(casePath);
        const article = page.locator("article");
        for (const party of parties) {
          await expect(article).toContainText(party.name);
          const links = article.getByRole("link", {
            name: party.name,
            exact: true,
          });
          if (party.published) {
            expect(await links.count(), party.name).toBeGreaterThan(0);
          } else {
            await expect(links, party.name).toHaveCount(0);
          }
        }
      }
    } finally {
      await client.end();
    }
  });
});

// Every case page comes from one template, so five pages with a summary and
// one without cover it.
test("renders complaint summaries with a compact source link", async ({
  page,
}) => {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query(
      `select c.slug, c.ai_complaint_summary
        from public.civil_cases c
        join public.page_path p
          on p.page_type = 'civil_case' and p.entity_kind = 'CivilCase'
         and p.entity_id = c.id and p.status = 'published'
        where c.ai_complaint_summary is not null order by c.id limit 5`,
    );
    // A case with no summary shows the page without the section.
    const { rows: absent } = await client.query(
      `select c.slug
        from public.civil_cases c
        join public.page_path p
          on p.page_type = 'civil_case' and p.entity_kind = 'CivilCase'
         and p.entity_id = c.id and p.status = 'published'
        where c.ai_complaint_summary is null order by c.id limit 1`,
    );
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      await page.goto(`/civil-cases/${row.slug}/`);
      const section = page.getByRole("region", {
        name: "AI-generated summary of the complaint",
        exact: true,
      });
      await expect(section).toBeVisible();
      await expect(
        section.getByRole("link", {
          name: "Read the complaint",
        }),
      ).toHaveAttribute("href", row.ai_complaint_summary.source.sourcePage);
      await expect(section).toContainText(
        row.ai_complaint_summary.summary.split(/\n\s*\n/)[0],
      );
      await expect(
        page.getByRole("region", {
          name: "Separate procedural context",
          exact: true,
        }),
      ).toHaveCount(0);
    }
    for (const row of absent) {
      await page.goto(`/civil-cases/${row.slug}/`);
      await expect(
        page.getByRole("heading", {
          name: "AI-generated summary of the complaint",
        }),
      ).toHaveCount(0);
      const donation = page
        .locator("section[aria-labelledby=complaint-summary-unavailable]")
        .getByRole("link", { name: "Donate", exact: true });
      await expect(donation).toHaveAttribute("href", "/donate/");
      await donation.click();
      await expect(page).toHaveURL(/\/donate\/$/);
    }
  } finally {
    await client.end();
  }
});

test("case page sections are spaced 1.6rem apart and the facts section has no top padding", async ({
  page,
}) => {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  let casePath: string;
  try {
    // Any one published case page.
    const { rows } = await client.query<{ path: string }>(
      `select p.path
        from public.page_path p
        where p.page_type = 'civil_case' and p.entity_kind = 'CivilCase'
          and p.status = 'published'
        order by p.entity_id limit 1`,
    );
    expect(rows).toHaveLength(1);
    casePath = rows[0].path;
  } finally {
    await client.end();
  }
  await page.goto(casePath);
  const rootFontSize = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
  );
  const rowGap = await page
    .locator(".detail-body--sections")
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).rowGap));
  expect(rowGap).toBeCloseTo(1.6 * rootFontSize, 3);
  await expect(page.locator(".civic-section--facts")).toHaveCSS(
    "padding-top",
    "0px",
  );
});

test("agency and place civil-case counts use only that agency's personnel links", async ({
  page,
}) => {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  let agency: { path: string; own_count: number; place_count: number };
  try {
    // An agency whose personnel also have cases linked only to their
    // assignments at other agencies. Those cases must not count here.
    const { rows } = await client.query<{
      path: string;
      own_count: number;
      place_count: number;
    }>(`
      with own as (
        select ao.agency_id, count(distinct cco.civil_case_id)::int as n
        from public.civil_case_personnel cco
        join public.agency_personnel ao on ao.id = cco.agency_personnel_id
        group by ao.agency_id
      )
      select
        bpp.path,
        own.n as own_count,
        (
          select count(distinct place_cco.civil_case_id)::int
          from public.agency place_agency
          join public.location_path place_lp
            on place_lp.location_path_id = place_agency.location_path_id
          join public.agency_personnel place_ao
            on place_ao.agency_id = place_agency.id
          join public.civil_case_personnel place_cco
            on place_cco.agency_personnel_id = place_ao.id
          where place_lp.path like lp.path || '%'
        ) as place_count
      from own
      join public.agency a on a.id = own.agency_id
      join public.location_path lp on lp.location_path_id = a.location_path_id
      join public.page_path bpp
        on bpp.page_type = 'agency'
         and bpp.entity_kind = 'Agency'
         and bpp.entity_id = a.id
         and bpp.status = 'published'
      where exists (
        select 1
        from public.civil_case_personnel cco
        join public.agency_personnel case_ao
          on case_ao.id = cco.agency_personnel_id
        join public.agency_personnel target_ao
          on target_ao.personnel_id = case_ao.personnel_id
         and target_ao.agency_id = a.id
        where case_ao.agency_id <> a.id
          and not exists (
            select 1
            from public.civil_case_personnel own_cco
            join public.agency_personnel own_ao
              on own_ao.id = own_cco.agency_personnel_id
            where own_cco.civil_case_id = cco.civil_case_id
              and own_ao.agency_id = a.id
          )
      )
      order by a.id
      limit 1
    `);
    expect(rows).toHaveLength(1);
    agency = rows[0];
  } finally {
    await client.end();
  }

  const ownCount = agency.own_count.toLocaleString("en-US");
  await page.goto(agency.path);
  await expect(
    page
      .getByRole("region", { name: /record totals$/ })
      .locator(".stat-cell")
      .filter({ has: page.getByText("Civil Cases", { exact: true }) })
      .locator(".ledger-value"),
  ).toHaveText(ownCount);

  await page.goto(`${agency.path}civil-cases/`);
  await expect(
    page.getByText(
      `${ownCount} civil cases tied to this agency's personnel records.`,
    ),
  ).toBeVisible();

  const placePath = `${agency.path.split("/").slice(0, 4).join("/")}/`;
  await page.goto(`${placePath}civil-cases/`);
  await expect(page.locator(".list-count")).toContainText(
    `${agency.place_count.toLocaleString("en-US")} cases`,
  );
});

// Cases from staff members' other jobs (openspec agency-staff-other-job-cases).
// The oracle reads the base tables, not the intake view the site reads: a case
// belongs to agency A's other-jobs list when it is linked to an assignment at
// another agency of a person who has an assignment at A, and to no assignment
// at A. Agencies and cases are picked at run time; no row id is written here.
const otherJobsSql = `
  with own_cases as (
    select distinct ap.agency_id, ccp.civil_case_id
    from public.civil_case_personnel ccp
    join public.agency_personnel ap on ap.id = ccp.agency_personnel_id
  ),
  other_links as (
    select distinct staff.agency_id, ccp.civil_case_id, job.personnel_id,
      job.agency_id as case_agency_id
    from public.agency_personnel staff
    join public.agency_personnel job
      on job.personnel_id = staff.personnel_id
     and job.agency_id <> staff.agency_id
    join public.civil_case_personnel ccp on ccp.agency_personnel_id = job.id
    where not exists (
      select 1 from own_cases own
      where own.agency_id = staff.agency_id
        and own.civil_case_id = ccp.civil_case_id
    )
  ),
  other_cases as (
    select distinct agency_id, civil_case_id from other_links
  ),
  agencies as (
    select a.id as agency_id, page.path,
      (select count(*) from own_cases o where o.agency_id = a.id)::int
        as own_count,
      (select count(*) from other_cases o where o.agency_id = a.id)::int
        as other_count
    from public.agency a
    join public.page_path page
      on page.page_type = 'agency' and page.entity_kind = 'Agency'
     and page.entity_id = a.id and page.status = 'published'
  )
`;

type OtherJobsAgency = {
  path: string;
  own_count: number;
  other_count: number;
  // The published page_path path of each other-jobs case that has one.
  other_case_paths: string[];
  // The published page_path path of each own case that has one.
  own_case_paths: string[];
};

const selectOtherJobsAgency = async (where: string) => {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query<OtherJobsAgency>(`
      ${otherJobsSql}
      select agencies.path, agencies.own_count, agencies.other_count,
        coalesce((
          select array_agg(case_page.path order by case_page.path)
          from other_cases o
          join public.page_path case_page
            on case_page.page_type = 'civil_case'
           and case_page.entity_kind = 'CivilCase'
           and case_page.entity_id = o.civil_case_id
           and case_page.status = 'published'
          where o.agency_id = agencies.agency_id
        ), '{}') as other_case_paths,
        coalesce((
          select array_agg(case_page.path order by case_page.path)
          from own_cases o
          join public.page_path case_page
            on case_page.page_type = 'civil_case'
           and case_page.entity_kind = 'CivilCase'
           and case_page.entity_id = o.civil_case_id
           and case_page.status = 'published'
          where o.agency_id = agencies.agency_id
        ), '{}') as own_case_paths
      from agencies
      where ${where}
      order by agencies.agency_id
      limit 1
    `);
    expect(rows.length, where).toBeGreaterThan(0);
    return rows[0];
  } finally {
    await client.end();
  }
};

const OTHER_JOBS_HEADING = "Cases from staff members' other jobs";
const OTHER_JOBS_EXPLANATION =
  "These cases are tied to a staff member's job at another agency, not to this agency.";
const OWN_CASES_HEADING = "Cases tied to this agency's personnel records";
const BANNED_CLAIMS =
  /verif|confirm|fact.?check|accura|at fault|misconduct|party|defendant|sued/i;
const caseCountText = (count: number) =>
  `${count.toLocaleString("en-US")} case${count === 1 ? "" : "s"}`;

const expectNoCombinedTotal = async (page: Page, agency: OtherJobsAgency) => {
  const total = agency.own_count + agency.other_count;
  if (total === agency.own_count || total === agency.other_count) return;
  await expect(page.locator("body")).not.toContainText(
    new RegExp(`\\b${total.toLocaleString("en-US")} (civil )?cases?\\b`),
  );
};

const expectNeutralSectionCopy = async (region: Locator) => {
  const copy = [
    await region.locator("h2").innerText(),
    await region.locator(".civic-section-head p").innerText(),
    await region.locator("p.civic-limit-note").innerText(),
  ].join(" ");
  expect(copy).not.toMatch(BANNED_CLAIMS);
};

const otherJobsHrefsOn = async (page: Page, path: string) => {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  const region = page.getByRole("region", {
    name: OTHER_JOBS_HEADING,
    exact: true,
  });
  return {
    region,
    rows: await region.locator("tbody tr").count(),
    hrefs: await region
      .locator("a.row-link")
      .evaluateAll((links) =>
        links.map((link) => link.getAttribute("href") || ""),
      ),
  };
};

test.describe("cases from staff members' other jobs", () => {
  test("agency page lists cases from staff members' other jobs separately", async ({
    page,
  }) => {
    const agency = await selectOtherJobsAgency(
      "agencies.own_count > 0 and agencies.other_count > 0",
    );
    await page.goto(agency.path);

    // The Civil Cases tile still shows only the agency's own cases.
    await expect(
      page
        .getByRole("region", { name: /record totals$/ })
        .locator(".stat-cell")
        .filter({ has: page.getByText("Civil Cases", { exact: true }) })
        .locator(".ledger-value"),
    ).toHaveText(agency.own_count.toLocaleString("en-US"));

    const region = page.getByRole("region", {
      name: OTHER_JOBS_HEADING,
      exact: true,
    });
    await expect(region).toBeVisible();
    await expect(region).toContainText(OTHER_JOBS_EXPLANATION);
    await expect(region.locator("p.civic-limit-note")).toHaveText(
      caseCountText(agency.other_count),
    );
    await expect(region.locator(".recent-list > *")).toHaveCount(
      Math.min(agency.other_count, 6),
    );
    const expected = new Set(agency.other_case_paths);
    const hrefs = await region
      .locator(".recent-list > a")
      .evaluateAll((links) =>
        links.map((link) => link.getAttribute("href") || ""),
      );
    for (const href of hrefs) {
      expect(expected.has(href), href).toBe(true);
    }
    await expect(
      region.getByRole("link", {
        name: "View all cases from staff members' other jobs",
      }),
    ).toHaveAttribute(
      "href",
      `${agency.path}civil-cases/#staff-other-job-cases`,
    );
    await expectNoCombinedTotal(page, agency);
    await expectNeutralSectionCopy(region);
  });

  test("agency page with no other-jobs cases shows no other-jobs block", async ({
    page,
  }) => {
    const agency = await selectOtherJobsAgency(
      "agencies.own_count > 0 and agencies.other_count = 0",
    );
    await page.goto(agency.path);
    await expect(
      page.getByRole("region", { name: OTHER_JOBS_HEADING, exact: true }),
    ).toHaveCount(0);
  });

  test("agency civil-cases page lists other-jobs cases in their own table", async ({
    page,
  }) => {
    const agency = await selectOtherJobsAgency(
      "agencies.own_count > 0 and agencies.other_count > 0",
    );
    const lastPage = Math.max(
      Math.ceil(agency.own_count / 50),
      Math.ceil(agency.other_count / 50),
    );
    const otherHrefs: string[] = [];
    const ownHrefs: string[] = [];
    let otherRows = 0;
    for (let pageNumber = 1; pageNumber <= lastPage; pageNumber += 1) {
      const path =
        pageNumber === 1
          ? `${agency.path}civil-cases/`
          : `${agency.path}civil-cases/page/${pageNumber}/`;
      const other = await otherJobsHrefsOn(page, path);
      otherHrefs.push(...other.hrefs);
      otherRows += other.rows;
      ownHrefs.push(
        ...(await page
          .getByRole("region", { name: OWN_CASES_HEADING, exact: true })
          .locator("a.row-link")
          .evaluateAll((links) =>
            links.map((link) => link.getAttribute("href") || ""),
          )),
      );
      if (pageNumber === 1) {
        await expect(
          page.getByText(
            `${agency.own_count.toLocaleString("en-US")} civil cases tied to this agency's personnel records.`,
          ),
        ).toBeVisible();
        const region = other.region;
        await expect(region).toContainText(OTHER_JOBS_EXPLANATION);
        await expect(region.locator("p.civic-limit-note")).toHaveText(
          caseCountText(agency.other_count),
        );
        await expectNoCombinedTotal(page, agency);
        await expectNeutralSectionCopy(region);
      }
    }
    expect(otherRows).toBe(agency.other_count);
    expect([...otherHrefs].sort()).toEqual(agency.other_case_paths);
    expect([...ownHrefs].sort()).toEqual(agency.own_case_paths);
    const own = new Set(ownHrefs);
    for (const href of otherHrefs) {
      expect(own.has(href), href).toBe(false);
    }
  });

  test("a shared case appears once and names every linked staff member", async ({
    page,
  }) => {
    const { Client } = await import("pg");
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    let rows: {
      agency_path: string;
      case_path: string;
      person_name: string;
      case_agency_name: string;
    }[];
    try {
      // A published case linked, through other jobs, to two or more people
      // who have an assignment at one published agency.
      rows = (
        await client.query(`
          ${otherJobsSql},
          shared as (
            select l.agency_id, l.civil_case_id
            from other_links l
            group by l.agency_id, l.civil_case_id
            having count(distinct l.personnel_id) >= 2
          ),
          chosen as (
            select s.agency_id, s.civil_case_id, agencies.path as agency_path,
              case_page.path as case_path
            from shared s
            join agencies on agencies.agency_id = s.agency_id
            join public.page_path case_page
              on case_page.page_type = 'civil_case'
             and case_page.entity_kind = 'CivilCase'
             and case_page.entity_id = s.civil_case_id
             and case_page.status = 'published'
            order by s.agency_id, s.civil_case_id
            limit 1
          )
          select chosen.agency_path, chosen.case_path,
            concat_ws(' ', p.first_name, p.last_name) as person_name,
            case_agency.name as case_agency_name
          from chosen
          join other_links l
            on l.agency_id = chosen.agency_id
           and l.civil_case_id = chosen.civil_case_id
          join public.personnel p on p.id = l.personnel_id
          join public.agency case_agency on case_agency.id = l.case_agency_id
          order by person_name, case_agency_name
        `)
      ).rows;
    } finally {
      await client.end();
    }
    expect(rows.length).toBeGreaterThan(1);
    const { agency_path, case_path } = rows[0];
    const other = await otherJobsHrefsOn(page, `${agency_path}civil-cases/`);
    expect(other.hrefs.filter((href) => href === case_path)).toHaveLength(1);
    const row = other.region
      .locator("tbody tr")
      .filter({ has: page.locator(`a.row-link[href="${case_path}"]`) });
    for (const link of rows) {
      await expect(row).toContainText(link.person_name);
      await expect(row).toContainText(link.case_agency_name);
    }
  });

  test("agency with only other-jobs cases has a civil-cases page", async ({
    page,
  }) => {
    const agency = await selectOtherJobsAgency(
      "agencies.own_count = 0 and agencies.other_count > 0",
    );
    const other = await otherJobsHrefsOn(page, `${agency.path}civil-cases/`);
    await expect(
      page.getByText("0 civil cases tied to this agency's personnel records."),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: OWN_CASES_HEADING, exact: true }),
    ).toHaveCount(0);
    expect(other.rows).toBe(Math.min(agency.other_count, 50));
    const expected = new Set(agency.other_case_paths);
    for (const href of other.hrefs) {
      expect(expected.has(href), href).toBe(true);
    }
    await expectNoCombinedTotal(page, agency);
  });

  test("later pages follow the longer list", async ({ page }) => {
    // The first request to civil-cases/page/N/ runs the route's
    // getStaticPaths, which loads every agency with a civil-cases page.
    test.setTimeout(300_000);
    // The data holds an agency whose own list runs past the other-jobs list.
    const agency = await selectOtherJobsAgency(
      `agencies.other_count > 0
       and ceil(agencies.own_count / 50.0) > ceil(agencies.other_count / 50.0)`,
    );
    const last = Math.ceil(agency.own_count / 50);
    const other = await otherJobsHrefsOn(
      page,
      `${agency.path}civil-cases/page/${last}/`,
    );
    expect(other.rows).toBe(0);
    await expect(other.region).toContainText("No more cases in this list.");
    await expect(other.region.locator("table")).toHaveCount(0);
    await expect(
      page
        .getByRole("region", { name: OWN_CASES_HEADING, exact: true })
        .locator("tbody tr"),
    ).toHaveCount(agency.own_count - 50 * (last - 1));
    const beyond = await page.goto(
      `${agency.path}civil-cases/page/${last + 1}/`,
    );
    expect(beyond?.status()).toBe(404);
  });
});

// Each own case whose civil_case page_path row is published renders as a link
// to that path, on the agency civil-cases pages and in the agency page's
// "Recent civil cases". The oracle reads civil_case_personnel, agency_personnel
// and page_path, not the views the site reads.
test("agency pages link each published own case to its page_path", async ({
  page,
}) => {
  // The first request to civil-cases/page/N/ runs the route's
  // getStaticPaths, which loads every agency with a civil-cases page.
  test.setTimeout(300_000);
  const agency = await selectOtherJobsAgency(
    "agencies.own_count > 50 and agencies.own_count > agencies.other_count",
  );
  expect(agency.own_case_paths.length).toBeGreaterThan(0);
  const lastPage = Math.ceil(agency.own_count / 50);
  const linked: string[] = [];
  for (let pageNumber = 1; pageNumber <= lastPage; pageNumber += 1) {
    await page.goto(
      pageNumber === 1
        ? `${agency.path}civil-cases/`
        : `${agency.path}civil-cases/page/${pageNumber}/`,
    );
    linked.push(
      ...(await page
        .getByRole("region", { name: OWN_CASES_HEADING, exact: true })
        .locator("tbody a.row-link")
        .evaluateAll((links) =>
          links.map((link) => link.getAttribute("href") || ""),
        )),
    );
  }
  expect([...linked].sort()).toEqual(agency.own_case_paths);

  await page.goto(agency.path);
  const recent = await page
    .locator("section.civic-section")
    .filter({
      has: page.getByRole("heading", { name: "Recent civil cases" }),
    })
    .locator(".recent-list > a")
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute("href") || ""),
    );
  expect(recent).toHaveLength(Math.min(6, agency.own_case_paths.length));
  const published = new Set(agency.own_case_paths);
  for (const href of recent) {
    expect(published.has(href), href).toBe(true);
  }
});
