import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { withDb } from "../../src/lib/db.js";

// Owner rule: no page links to a page that does not exist. A link to an entity
// page is built only from that entity's published page_path row; otherwise the
// entity renders as text. Each test opens one page of a kind and requests every
// internal link on it; each must answer 200.

const checked = new Map<string, number>();

const expectInternalLinksResolve = async (
  page: Page,
  request: APIRequestContext,
  path: string,
) => {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  const hrefs = await page
    .locator('a[href^="/"]')
    .evaluateAll((links) => [
      ...new Set(
        links
          .map((link) => link.getAttribute("href")!.split(/[?#]/)[0])
          .filter((href) => href && !href.startsWith("//")),
      ),
    ]);
  expect(hrefs.length, `${path} has internal links`).toBeGreaterThan(0);
  const broken: string[] = [];
  const unchecked = hrefs.filter((href) => !checked.has(href));
  for (let offset = 0; offset < unchecked.length; offset += 8) {
    await Promise.all(
      unchecked.slice(offset, offset + 8).map(async (href) => {
        const result = await request.get(href, { maxRedirects: 0 });
        checked.set(href, result.status());
      }),
    );
  }
  for (const href of hrefs) {
    const status = checked.get(href);
    if (status !== 200) broken.push(`${href} (${status})`);
  }
  expect(broken, `${path} links to pages that do not exist`).toEqual([]);
};

const onePath = async (sql: string) => {
  const [row] = await withDb(
    async (client) => (await client.query<{ path: string }>(sql)).rows,
  );
  expect(row, sql).toBeDefined();
  return row.path;
};

// The smallest published page of each kind keeps the link count low.
const samples: [string, string][] = [
  [
    "agency page",
    `select ap.path from public.site_agency_page ap
     where ap.personnel_count > 0 and ap.civil_case_count > 0
     order by ap.personnel_count, ap.agency_id limit 1`,
  ],
  [
    "agency topic page",
    `select topic.path from public.page_path topic
     join public.site_agency_page ap on ap.agency_id = topic.entity_id
     where topic.page_type = 'topic' and topic.entity_kind = 'Agency'
       and topic.status = 'published' and topic.path like '%/personnel/'
     order by ap.personnel_count, topic.path limit 1`,
  ],
  [
    "agency page with cases from staff members' other jobs",
    `select ap.path from public.site_agency_page ap
     where exists (
       select 1 from public.site_agency_staff_other_civil_case other
       where other.agency_id = ap.agency_id
     )
     order by ap.personnel_count, ap.agency_id limit 1`,
  ],
  [
    "agency civil-cases page with cases from staff members' other jobs",
    `select topic.path from public.page_path topic
     join public.site_agency_page ap on ap.agency_id = topic.entity_id
     where topic.page_type = 'topic' and topic.entity_kind = 'Agency'
       and topic.status = 'published' and topic.path like '%/civil-cases/'
       and exists (
         select 1 from public.site_agency_staff_other_civil_case other
         where other.agency_id = ap.agency_id
       )
     order by ap.personnel_count, topic.path limit 1`,
  ],
  [
    "person page",
    `select page.path from public.page_path page
     join public.page_path topic on topic.entity_kind = 'Personnel'
      and topic.entity_id = page.entity_id and topic.page_type = 'topic'
      and topic.status = 'published'
     where page.page_type = 'personnel' and page.status = 'published'
     order by page.path limit 1`,
  ],
  [
    "person topic page",
    `select topic.path from public.page_path topic
     where topic.page_type = 'topic' and topic.entity_kind = 'Personnel'
       and topic.status = 'published'
     order by topic.path limit 1`,
  ],
  [
    "civil case page",
    `select path from public.page_path
     where page_type = 'civil_case' and status = 'published'
     order by path limit 1`,
  ],
  [
    "report page",
    `select path from public.page_path
     where page_type = 'report' and status = 'published'
     order by path limit 1`,
  ],
  [
    "report archive page",
    `select path from public.page_path
     where page_type = 'report_archive' and status = 'published'
     order by length(path) desc, path limit 1`,
  ],
  [
    "place page",
    `select lp.path from public.site_location_page lp
     where lp.level = 'place'
     order by lp.agency_count, lp.path limit 1`,
  ],
  [
    "location topic page",
    `select path from public.page_path
     where page_type = 'topic' and entity_kind = 'LocationPath'
       and status = 'published'
     order by path limit 1`,
  ],
  [
    "licensing authority page",
    `select path from public.page_path
     where page_type = 'licensing_authority' and status = 'published'
     order by path limit 1`,
  ],
  [
    "federal agency page",
    `select path from public.page_path
     where page_type = 'federal_agency' and status = 'published'
     order by path limit 1`,
  ],
  [
    "federal agency topic page",
    `select path from public.page_path
     where page_type = 'topic' and entity_kind = 'FederalAgency'
       and status = 'published'
     order by path limit 1`,
  ],
];

for (const [kind, sql] of samples) {
  test(`${kind} links only to pages that exist`, async ({ page, request }) => {
    test.setTimeout(300_000);
    await expectInternalLinksResolve(page, request, await onePath(sql));
  });
}

for (const path of ["/personnel/", "/federal/", "/civil-cases/"]) {
  test(`${path} links only to pages that exist`, async ({ page, request }) => {
    await expectInternalLinksResolve(page, request, path);
  });
}

// Every federal agency page links its personnel/, reports/ and civil-cases/
// topics exactly when the topic's page_path row is published, each link
// answers 200, and a topic without a published row is not built.
test("every federal agency topic link resolves", async ({ page, request }) => {
  test.setTimeout(300_000);
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{ path: string; topics: string[] }>(
          `select agency.path,
                  coalesce(
                    array_agg(topic.path order by topic.path)
                      filter (where topic.path is not null),
                    '{}'
                  ) as topics
           from public.page_path agency
           left join public.page_path topic
             on topic.page_type = 'topic'
            and topic.entity_kind = 'FederalAgency'
            and topic.entity_id = agency.entity_id
            and topic.status = 'published'
           where agency.page_type = 'federal_agency'
             and agency.status = 'published'
           group by agency.path
           order by agency.path`,
        )
      ).rows,
  );
  expect(rows.length, "published federal agency pages").toBeGreaterThan(0);
  for (const { path, topics } of rows) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    const topicHrefs = await page
      .locator('a[href^="/federal/"]')
      .evaluateAll(
        (links, agencyPath) => [
          ...new Set(
            links
              .map((link) => link.getAttribute("href")!.split(/[?#]/)[0])
              .filter((href) =>
                ["personnel/", "reports/", "civil-cases/"].some(
                  (topic) => href === `${agencyPath}${topic}`,
                ),
              ),
          ),
        ],
        path,
      );
    expect(topicHrefs.sort(), `${path} topic links`).toEqual(topics);
    for (const topic of ["personnel/", "reports/", "civil-cases/"]) {
      const topicPath = `${path}${topic}`;
      const result = await request.get(topicPath, { maxRedirects: 0 });
      expect(result.status(), topicPath).toBe(
        topics.includes(topicPath) ? 200 : 404,
      );
    }
  }
});
