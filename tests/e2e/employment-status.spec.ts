import { expect, test } from "@playwright/test";
import { withDb } from "../../src/lib/db.js";

test("a retained reversed-date assignment does not claim current or former employment", async ({
  page,
}) => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{ slug: string }>(`
    select p.slug from public.personnel p
    join public.page_path page
      on page.page_type = 'personnel'
     and page.entity_kind = 'Personnel'
     and page.entity_id = p.id
     and page.status = 'published'
    join (
      select personnel_id from public.agency_personnel
      group by personnel_id
      having count(*)=1 and bool_or(end_date < start_date)
    ) ap on ap.personnel_id=p.id
    order by p.id limit 1
  `)
      ).rows,
  );
  expect(rows).toHaveLength(1);
  const response = await page.goto(`/personnel/${rows[0].slug}/`);
  expect(response?.status()).toBe(200);
  await expect(page.getByText("Recorded agency", { exact: true })).toHaveCount(
    1,
  );
  await expect(
    page.getByText("Status uncertain", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("Completed", { exact: true })).toHaveCount(0);
  const schemas = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  const people = schemas
    .flatMap((text) => JSON.parse(text)["@graph"] ?? [])
    .filter((node) => node["@type"] === "Person");
  expect(people.length).toBeGreaterThan(0);
  for (const person of people) expect(person).not.toHaveProperty("worksFor");
  for (const destination of ["/personnel/new/", "/personnel/suggest-edit/"]) {
    const payload = await page
      .locator(`[data-prefill-to="${destination}"]`)
      .first()
      .getAttribute("data-prefill-payload");
    expect(payload).not.toBeNull();
    const fields = JSON.parse(payload!);
    expect(fields.currentAgency ?? fields.currentEmployer).toBe("");
    expect(fields.pastEmployers).toBe("");
  }
});

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The agency a personnel page names comes from the intake view
// site_personnel_headline_assignment. A page that drops the agency from its
// title, hero or structured data fails here.
const headlineSample = async (basis: string) => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{
          slug: string;
          agency_name: string;
          agency_path: string;
        }>(
          `
    select p.slug, a.name as agency_name, lp.path || a.slug || '/' as agency_path
    from public.site_personnel_headline_assignment h
    join public.personnel p on p.id = h.personnel_id
    join public.agency a on a.id = h.agency_id
    join public.location_path lp on lp.location_path_id = a.location_path_id
    join public.page_path bpp
      on bpp.page_type = 'agency'
       and bpp.entity_kind = 'Agency'
       and bpp.entity_id = a.id
       and bpp.status = 'published'
    where h.headline_basis = $1 and p.deceased_on is null
    order by p.id limit 1
  `,
          [basis],
        )
      ).rows,
  );
  expect(rows).toHaveLength(1);
  return rows[0];
};

const personAndOrganization = async (page: import("@playwright/test").Page) => {
  const graph = (
    await page.locator('script[type="application/ld+json"]').allTextContents()
  ).flatMap((text) => JSON.parse(text)["@graph"] ?? []);
  return {
    person: graph.find((node) => node["@type"] === "Person"),
    organization: graph.find(
      (node) => node["@type"] === "GovernmentOrganization",
    ),
  };
};

test("a current headline names the agency in the title, hero and worksFor", async ({
  page,
}) => {
  const sample = await headlineSample("Current");
  const response = await page.goto(`/personnel/${sample.slug}/`);
  expect(response?.status()).toBe(200);
  expect(await page.title()).toMatch(
    new RegExp(
      `\\| ${escapeRegExp(sample.agency_name)} \\| PoliceConduct\\.org$`,
    ),
  );
  await expect(page.locator(".personnel-current-line")).toContainText(
    `Current agency: ${sample.agency_name}`,
  );
  await expect(
    page.locator(".personnel-current-line a", { hasText: sample.agency_name }),
  ).toHaveAttribute("href", sample.agency_path);
  await expect(
    page.locator(".personnel-profile-aside .personnel-status-pill"),
  ).toHaveText("Active");
  const { person, organization } = await personAndOrganization(page);
  expect(organization?.name).toBe(sample.agency_name);
  expect(person.worksFor).toEqual({ "@id": organization["@id"] });
});

test("an ended headline names the most recent agency without worksFor", async ({
  page,
}) => {
  const sample = await headlineSample("Most recent");
  const response = await page.goto(`/personnel/${sample.slug}/`);
  expect(response?.status()).toBe(200);
  expect(await page.title()).toMatch(
    new RegExp(
      `\\| Most recent: ${escapeRegExp(sample.agency_name)} \\| PoliceConduct\\.org$`,
    ),
  );
  await expect(page.locator(".personnel-current-line")).toContainText(
    `Most recent agency: ${sample.agency_name}`,
  );
  await expect(page.locator(".personnel-assignment-ended")).toHaveCount(1);
  await expect(
    page.locator(".personnel-profile-aside .personnel-status-pill"),
  ).toHaveText("Former");
  const { person, organization } = await personAndOrganization(page);
  expect(organization?.name).toBe(sample.agency_name);
  expect(person).not.toHaveProperty("worksFor");
});

test("personnel list structured data names each person's headline agency", async ({
  page,
}) => {
  const response = await page.goto("/personnel/");
  expect(response?.status()).toBe(200);
  const collection = (
    await page.locator('script[type="application/ld+json"]').allTextContents()
  )
    .map((text) => JSON.parse(text))
    .find((node) => node["@type"] === "CollectionPage");
  const items: {
    item: { url: string; worksFor?: { "@type": string; name: string } };
  }[] = collection.mainEntity.itemListElement;
  expect(items.length).toBeGreaterThan(0);
  const slugs = items.map(
    ({ item }) => new URL(item.url).pathname.split("/")[2],
  );
  const agencyBySlug = new Map(
    (
      await withDb(
        async (client) =>
          (
            await client.query<{ slug: string; agency_name: string }>(
              `select p.slug, a.name as agency_name
               from public.site_personnel_headline_assignment h
               join public.personnel p on p.id = h.personnel_id
               join public.agency a on a.id = h.agency_id
               where p.slug = any($1)`,
              [slugs],
            )
          ).rows,
      )
    ).map((row) => [row.slug, row.agency_name]),
  );
  items.forEach(({ item }, index) => {
    expect(item.worksFor).toEqual({
      "@type": "GovernmentOrganization",
      name: agencyBySlug.get(slugs[index]),
    });
    expect(item.worksFor?.name).toBeTruthy();
  });
});

test("Texas report titles remain report titles in visible links and structured data", async ({
  page,
}) => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{ title: string }>(`
    select r.title from public.reviews r join public.location_path l on l.location_path_id=r.location_path_id
    where l.path like '/tx/%' order by r.incident_date desc,r.id
  `)
      ).rows,
  );
  expect(rows.length).toBeGreaterThan(0);
  const response = await page.goto("/tx/reports/");
  expect(response?.status()).toBe(200);
  expect(
    await page.locator(".report-archive-list a > span").allTextContents(),
  ).toEqual(rows.map((row) => row.title));
  const schemas = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  const collection = schemas
    .map((text) => JSON.parse(text))
    .find((node) => node["@type"] === "CollectionPage");
  expect(
    collection.mainEntity.itemListElement.map(
      (item: { name: string }) => item.name,
    ),
  ).toEqual(rows.map((row) => row.title));
});

test("/personnel/ lists only reached personnel with a Current row", async ({
  page,
}) => {
  // A person is listed when the person page is published and a Current row,
  // by site_agency_personnel_employment, is at an agency with a published
  // agency page.
  const expected = await withDb(
    async (client) =>
      (
        await client.query<{ slug: string }>(`
    select distinct p.slug
    from public.personnel p
    join public.page_path person_page
      on person_page.page_type = 'personnel'
     and person_page.entity_kind = 'Personnel'
     and person_page.entity_id = p.id
     and person_page.status = 'published'
    join public.agency_personnel ap on ap.personnel_id = p.id
    join public.site_agency_personnel_employment e
      on e.agency_personnel_id = ap.id and e.employment_status = 'Current'
    join public.page_path agency_page
      on agency_page.page_type = 'agency'
     and agency_page.entity_kind = 'Agency'
     and agency_page.entity_id = ap.agency_id
     and agency_page.status = 'published'
  `)
      ).rows,
  );
  expect(expected.length).toBeGreaterThan(0);
  const response = await page.goto("/personnel/");
  expect(response?.status()).toBe(200);
  await expect(page.getByText(`${expected.length} personnel`)).toBeVisible();
  const collection = (
    await page.locator('script[type="application/ld+json"]').allTextContents()
  )
    .map((text) => JSON.parse(text))
    .find((node) => node["@type"] === "CollectionPage");
  const listed: string[] = collection.mainEntity.itemListElement.map(
    ({ item }: { item: { url: string } }) =>
      new URL(item.url).pathname.split("/")[2],
  );
  expect(listed.length).toBeGreaterThan(0);
  const allowed = new Set(expected.map((row) => row.slug));
  for (const slug of listed) expect(allowed.has(slug)).toBe(true);
});

test("a person page exists exactly when its page_path row is published", async ({
  page,
}) => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{ path: string; status: string }>(`
    (select path, status from public.page_path
     where page_type = 'personnel' and status = 'published'
     order by path limit 1)
    union all
    (select path, status from public.page_path
     where page_type = 'personnel' and status = 'aged_out'
     order by path limit 1)
  `)
      ).rows,
  );
  const published = rows.find((row) => row.status === "published");
  expect(published).toBeDefined();
  expect((await page.goto(published!.path))?.status()).toBe(200);
  const agedOut = rows.find((row) => row.status === "aged_out");
  if (agedOut) {
    expect((await page.goto(agedOut.path))?.status()).toBe(404);
  }
});

test("an unreached agency in a person's history renders as text", async ({
  page,
}) => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{
          path: string;
          agency_personnel_id: string;
          agency_name: string;
        }>(`
    select person_page.path, ap.id as agency_personnel_id, a.name as agency_name
    from public.page_path person_page
    join public.agency_personnel ap
      on ap.personnel_id = person_page.entity_id
    join public.agency a on a.id = ap.agency_id
    where person_page.page_type = 'personnel'
      and person_page.entity_kind = 'Personnel'
      and person_page.status = 'published'
      and not exists (
        select 1 from public.page_path agency_page
        where agency_page.page_type = 'agency'
          and agency_page.entity_kind = 'Agency'
          and agency_page.entity_id = a.id
          and agency_page.status = 'published')
    order by person_page.path, ap.id limit 1
  `)
      ).rows,
  );
  expect(rows).toHaveLength(1);
  const response = await page.goto(rows[0].path);
  expect(response?.status()).toBe(200);
  const row = page.locator(
    `[data-agency-assignment-id="${rows[0].agency_personnel_id}"]`,
  );
  await expect(row.locator("th")).toContainText(rows[0].agency_name);
  await expect(row.locator("th a")).toHaveCount(0);
});

// employment_status (intake): an end on or after the as-of date is Current,
// an end before it is Former. A person whose only row ends on or after as-of
// is headlined as Current; one whose only row ends before as-of as Former.
const separationSample = async (comparison: ">=" | "<") => {
  const rows = await withDb(
    async (client) =>
      (
        await client.query<{ slug: string; end_date: string }>(`
    select p.slug, public.employment_end(ap)::text as end_date
    from public.personnel p
    join public.page_path page
      on page.page_type = 'personnel'
     and page.entity_kind = 'Personnel'
     and page.entity_id = p.id
     and page.status = 'published'
    join public.agency_personnel ap on ap.personnel_id = p.id
    join public.site_refresh refresh on true
    where public.employment_end(ap) ${comparison} refresh.as_of
      and (ap.start_date is null or ap.start_date <= refresh.as_of)
      and p.deceased_on is null
      and (select count(*) from public.agency_personnel other
           where other.personnel_id = p.id) = 1
    order by p.id limit 1
  `)
      ).rows,
  );
  expect(rows).toHaveLength(1);
  return rows[0];
};

test("a reported separation on or after as-of is current until that date", async ({
  page,
}) => {
  const current = await separationSample(">=");
  expect((await page.goto(`/personnel/${current.slug}/`))?.status()).toBe(200);
  await expect(page.locator(".personnel-current-line")).toContainText(
    "Current agency:",
  );
  await expect(
    page.locator(".personnel-profile-aside .personnel-status-pill"),
  ).toHaveText("Active");

  const former = await separationSample("<");
  expect((await page.goto(`/personnel/${former.slug}/`))?.status()).toBe(200);
  await expect(page.locator(".personnel-current-line")).toContainText(
    "Most recent agency:",
  );
  await expect(
    page.locator(".personnel-profile-aside .personnel-status-pill"),
  ).toHaveText("Former");
});
