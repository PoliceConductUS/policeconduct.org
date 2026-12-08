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
    resolvePath: (specifier) => specifier,
  });
  const code = ts.transpile(
    compiled.code.replace(/^import "<stdin>\?astro&type=style[^"\n]*";$/gm, ""),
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

test("agency pages equal selected_agency", async ({ page }) => {
  test.setTimeout(180_000);
  const {
    rows: [{ as_of: asOf }],
  } = await client.query(
    "select as_of::text as as_of from public.site_refresh",
  );
  const { rows } = await client.query(
    `
    with expected as (
      select lp.path || a.slug || '/' as path
      from public.selected_agency($1::date) a
      join public.location_path lp using (location_path_id)
    ), actual as (
      select path
      from public.page_path
      where page_type = 'agency' and status = 'published'
    )
    select path, 'missing' as problem
    from (select path from expected except select path from actual) missing
    union all
    select path, 'unexpected' as problem
    from (select path from actual except select path from expected) unexpected
  `,
    [asOf],
  );
  expect(rows).toEqual([]);

  const {
    rows: [selected],
  } = await client.query(
    `select lp.path || a.slug || '/' as path
     from public.selected_agency($1::date) a
     join public.location_path lp using (location_path_id)
     order by a.id limit 1`,
    [asOf],
  );
  expect(selected).toBeDefined();
  expect((await page.goto(selected.path))?.status()).toBe(200);

  const {
    rows: [agedOut],
  } = await client.query(
    `select lp.path || a.slug || '/' as path
     from public.aged_out_agency($1::date) a
     join public.location_path lp using (location_path_id)
     order by a.id limit 1`,
    [asOf],
  );
  expect(agedOut).toBeDefined();
  expect((await page.goto(agedOut.path))?.status()).toBe(404);
});
test("aged-out agency is omitted from place navigation", async ({ page }) => {
  const {
    rows: [agency],
  } = await client.query(`
    select a.id, a.name, lp.path, lp.path || a.slug || '/' as href
    from public.page_path aged
    join public.agency a on a.id = aged.entity_id
    join public.location_path lp on lp.location_path_id = a.location_path_id
    where aged.page_type = 'agency'
      and aged.entity_kind = 'Agency'
      and aged.status = 'aged_out'
      and exists (
        select 1
        from public.agency other
        join public.page_path published
          on published.page_type = 'agency'
         and published.entity_kind = 'Agency'
         and published.entity_id = other.id
         and published.status = 'published'
        where other.location_path_id = a.location_path_id
      )
    order by a.id limit 1
  `);
  expect(agency).toBeDefined();
  await page.goto(agency.path);
  await expect(
    page.locator(`#civic-jump option[value="${agency.href}"]`),
  ).toHaveCount(0);
});
test("agency current and former counts count each person once", async ({
  page,
}) => {
  const { rows: mismatches } = await client.query(`
    select c.agency_id
    from public.site_agency_count c
    left join (
      select agency_id, count(distinct personnel_id) as people
      from public.site_assignment
      group by agency_id
    ) distinct_people on distinct_people.agency_id = c.agency_id
    where c.personnel_count <> coalesce(distinct_people.people, 0)
       or c.personnel_count <> c.current_personnel_count
            + c.former_personnel_count + c.unknown_personnel_count
  `);
  expect(mismatches).toEqual([]);

  const {
    rows: [agency],
  } = await client.query(`
    select ap.path, c.personnel_count, c.current_personnel_count,
           c.former_personnel_count, c.unknown_personnel_count
    from public.site_agency_count c
    join public.site_agency_page ap on ap.agency_id = c.agency_id
    join public.page_path topic
      on topic.page_type = 'topic'
     and topic.entity_kind = 'Agency'
     and topic.entity_id = c.agency_id
     and topic.status = 'published'
     and topic.path = ap.path || 'personnel/'
    where c.personnel_count < c.assignment_count
    order by c.personnel_count, c.agency_id
    limit 1
  `);
  expect(agency).toBeDefined();
  await page.goto(`${agency.path}personnel/`);
  const uncertain = agency.unknown_personnel_count
    ? ` · ${agency.unknown_personnel_count.toLocaleString("en-US")} uncertain`
    : "";
  await expect(page.locator("[data-roster-summary]")).toHaveText(
    `${agency.personnel_count.toLocaleString("en-US")} personnel · ${agency.current_personnel_count.toLocaleString("en-US")} current · ${agency.former_personnel_count.toLocaleString("en-US")} former${uncertain}`,
  );
});
test("an unreached related row renders as text on an agency page", async () => {
  // A case whose own page_path row is not published has no caseUrl, so
  // AgencyCivilCasesPage renders its title without a link.
  const { buildAgencyCivilCaseRows } =
    await import("../../src/lib/data/agency-civil-case-rows");
  const caseRecord = (id: string, caseUrl: string | null) => ({
    id,
    slug: id,
    title: `Case ${id}`,
    cause_number: null,
    filed_date: "2024-01-01",
    date_terminated: null,
    court: null,
    outcome: null,
    caseUrl,
    officers: [
      { id: `${id}-person`, first_name: "A", last_name: "B", path: null },
    ],
  });
  const rows = buildAgencyCivilCaseRows({
    civilCases: [
      caseRecord("reached", "/civil-cases/reached/"),
      caseRecord("unreached", null),
    ],
  } as unknown as Parameters<typeof buildAgencyCivilCaseRows>[0]);
  const unreached = rows.find((row) => row.id === "unreached");
  expect(unreached?.title).toBe("Case unreached");
  expect(unreached?.caseUrl).toBeNull();
  expect(unreached?.personnel[0].href).toBeNull();
  expect(rows.find((row) => row.id === "reached")?.caseUrl).toBe(
    "/civil-cases/reached/",
  );

  // On the real corpus, every case on an agency's civil-cases/ list links
  // exactly when its own published page_path row exists.
  const { rows: agencies } = await client.query(`
    select a.agency_id as id, a.path
    from public.site_agency_page a
    join public.page_path topic
      on topic.page_type = 'topic'
     and topic.entity_kind = 'Agency'
     and topic.entity_id = a.agency_id
     and topic.status = 'published'
     and topic.path = a.path || 'civil-cases/'
    order by a.path limit 25
  `);
  expect(agencies.length).toBeGreaterThan(0);
  const { loadAgencyDetail } = await import("../../src/lib/data/agency-detail");
  for (const agency of agencies) {
    const detail = await loadAgencyDetail(agency.id);
    const { rows: published } = await client.query(
      `select entity_id, path from public.page_path
       where page_type = 'civil_case' and entity_kind = 'CivilCase'
         and status = 'published' and entity_id = any($1)`,
      [detail.civilCases.map((record: { id: string }) => record.id)],
    );
    const pathById = new Map(
      published.map((row: { entity_id: string; path: string }) => [
        row.entity_id,
        row.path,
      ]),
    );
    for (const record of detail.civilCases) {
      expect(record.caseUrl).toBe(pathById.get(record.id) ?? null);
    }
  }
});
test("report keeps authored description and displays distinct narrative fields", async ({
  page,
}) => {
  const html = await renderComponent("ReportNarrative", {
    description: "<p>I described my experience.</p>",
    facts: {
      whatHappened: "The officer stopped me.",
      feelings: "I felt worried.",
      desiredOutcome: "I want an explanation.",
      whatElse: "My neighbor saw it.",
      purpose: "I am sharing my account.",
    },
  });
  await page.setContent(html);
  await expect(
    page.getByText("I described my experience.", { exact: true }),
  ).toBeVisible();
  for (const value of [
    "The officer stopped me.",
    "I felt worried.",
    "I want an explanation.",
    "My neighbor saw it.",
    "I am sharing my account.",
  ])
    await expect(page.getByText(value, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "How it felt" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Requested outcome" }),
  ).toBeVisible();
  const dedup = await renderComponent("ReportNarrative", {
    description: "<p>I want an explanation.</p>",
    facts: { whatHappened: "I want an explanation." },
  });
  await page.setContent(dedup);
  await expect(
    page.getByText("I want an explanation.", { exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: "What happened" }),
  ).toHaveCount(1);
  await page.setContent(
    await renderComponent("ReportNarrative", {
      description: "<p>I felt Angry and want an explanation.</p>",
      facts: { feelings: "Angry", desiredOutcome: "want an explanation" },
    }),
  );
  await expect(
    page.getByRole("heading", { name: "How it felt" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Requested outcome" }),
  ).toBeVisible();
});
test("closed case displays ending date and incident geography without an internal update date", async ({
  page,
}) => {
  const {
    rows: [row],
  } =
    await client.query(`select c.slug, c.date_terminated::text, lp.path, lp.display_name
    from public.civil_cases c join public.location_path lp on lp.location_path_id = c.location_path_id
    where c.date_terminated is not null and c.updated_at is not null order by c.slug limit 1`);
  expect(row).toBeDefined();
  await page.goto(`/civil-cases/${row.slug}/`);
  const closed = page
    .locator(".fact-list div")
    .filter({ has: page.locator("dt").getByText("Closed", { exact: true }) });
  await expect(closed.locator("dd")).toContainText(
    new Date(row.date_terminated + "T12:00:00Z").toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }),
  );
  const incident = page.locator(".fact-list div").filter({
    has: page.locator("dt").getByText("Incident location", { exact: true }),
  });
  await expect(
    incident.getByRole("link", { name: row.display_name }),
  ).toHaveAttribute("href", row.path);
  await expect(
    page.locator(".fact-list dt").getByText("Updated", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "What the complaint says", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("This page updates as", { exact: false }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Learn about CourtListener alerts" }),
  ).toHaveAttribute("href", "https://www.courtlistener.com/help/alerts/");
});
test("coverage preserves source, publication date, notes and linked personnel", async ({
  page,
}) => {
  await page.setContent(
    await renderComponent("CoverageLinks", {
      links: [
        {
          id: "coverage-test",
          title: "Local account",
          url: "https://example.test/story",
          source_name: "Local News",
          published_at: "2026-09-01",
          notes: "Article mentions this person.",
          officers: [
            {
              slug: "sample-person",
              first_name: "Sample",
              last_name: "Person",
            },
          ],
        },
      ],
    }),
  );
  await expect(
    page.getByRole("link", { name: "Local account" }),
  ).toHaveAttribute("href", "https://example.test/story");
  await expect(page.getByText("Local News", { exact: true })).toBeVisible();
  await expect(page.getByText("Sep 1, 2026", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Article mentions this person.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sample Person" }),
  ).toHaveAttribute("href", "/personnel/sample-person/");
  await page.setContent(await renderComponent("CoverageLinks", { links: [] }));
  await expect(
    page.getByRole("heading", { name: "News coverage" }),
  ).toHaveCount(0);
});

test("report facts use current narrative columns and known update date renders", async ({
  page,
}) => {
  const { buildReportFacts } = await import("../../src/lib/report-detail");
  expect(
    buildReportFacts({
      how_felt: "I felt heard.",
      desired_outcome: "An answer.",
      what_happened: "A stop.",
      what_else: "A witness.",
      purpose: "To share.",
    }),
  ).toMatchObject({
    feelings: "I felt heard.",
    desiredOutcome: "An answer.",
    whatHappened: "A stop.",
    whatElse: "A witness.",
    purpose: "To share.",
  });
  const {
    rows: [row],
  } = await client.query(
    `select r.desired_outcome, lp.path, r.slug, to_char(r.incident_date,'YYYY/MM/DD') as day from public.reviews r join public.location_path lp on lp.location_path_id = r.location_path_id where r.desired_outcome is not null and r.updated_at is not null order by r.slug limit 1`,
  );
  expect(row).toBeDefined();
  await page.goto(`${row.path}reports/${row.day}/${row.slug}/`);
  await expect(
    page.getByRole("heading", { name: "Requested outcome" }),
  ).toBeVisible();
  await expect(
    page.getByText(row.desired_outcome, { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".fact-list dt").getByText("Updated", { exact: true }),
  ).toBeVisible();
});

test("report incident date matches the UTC date in its canonical route", async ({
  page,
}) => {
  const {
    rows: [row],
  } = await client.query(`select r.slug, r.incident_date, lp.path
    from public.reviews r join public.location_path lp on lp.location_path_id = r.location_path_id
    where r.slug = 'mn-state-patrol-lt-john-farmakes-voicemail-m0n1o2'`);
  expect(row).toBeDefined();
  const incident = new Date(row.incident_date);
  const day = incident.toISOString().slice(0, 10).replaceAll("-", "/");
  await page.goto(`${row.path}reports/${day}/${row.slug}/`);
  const fact = page.locator(".fact-list div").filter({
    has: page.locator("dt").getByText("Incident date", { exact: true }),
  });
  await expect(fact.locator("dd")).toHaveText(
    new Intl.DateTimeFormat("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(incident),
  );
});

test("aged-out agencies remain in personnel history without links to ungenerated pages", async ({
  page,
}) => {
  const {
    rows: [assignment],
  } = await client.query(`select ap.id, pp.path as personnel_path, a.name,
      lp.path || a.slug || '/' as href
    from public.page_path aged
    join public.agency a on a.id = aged.entity_id
    join public.location_path lp on lp.location_path_id = a.location_path_id
    join public.agency_personnel ap on ap.agency_id = a.id
    join public.page_path pp
      on pp.page_type = 'personnel'
     and pp.entity_kind = 'Personnel'
     and pp.entity_id = ap.personnel_id
     and pp.status = 'published'
    where aged.page_type = 'agency'
      and aged.entity_kind = 'Agency'
      and aged.status = 'aged_out'
    order by ap.id limit 1`);
  expect(assignment).toBeDefined();
  await page.goto(assignment.personnel_path);
  await expect(
    page.locator(`[data-agency-assignment-id="${assignment.id}"]`),
  ).toContainText(assignment.name);
  await expect(page.locator(`a[href="${assignment.href}"]`)).toHaveCount(0);
});

test("multi-agency personnel history lives on the profile, not an agencies subpage", async ({
  page,
}) => {
  const {
    rows: [officer],
  } = await client.query(
    `select pp.path,
            count(*)::int as assignment_count,
            count(distinct ap.agency_id)::int as agency_count
     from public.page_path pp
     join public.agency_personnel ap on ap.personnel_id = pp.entity_id
     where pp.page_type = 'personnel'
       and pp.entity_kind = 'Personnel'
       and pp.status = 'published'
       and pp.entity_id in (
         select personnel_id from public.agency_personnel
         group by personnel_id having count(distinct agency_id) > 1
         order by personnel_id limit 200)
     group by pp.path
     order by pp.path limit 1`,
  );
  expect(officer.agency_count).toBeGreaterThan(1);
  await page.goto(officer.path);
  await expect(page.locator("#agency-assignments tbody tr")).toHaveCount(
    officer.assignment_count,
  );
  await expect(page.locator(`a[href="${officer.path}agencies/"]`)).toHaveCount(
    0,
  );
});
