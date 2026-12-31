import { expect, test } from "./page-fixture";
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
const previousTimezone = process.env.TZ;
test.beforeAll(async () => {
  process.env.TZ = "America/Los_Angeles";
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
  if (previousTimezone === undefined) delete process.env.TZ;
  else process.env.TZ = previousTimezone;
});

const sourceRoot = new URL("../../src/", import.meta.url);
const transpile = (code: string) =>
  ts.transpile(code, {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
  });

// Compiles a component, and each component it imports, into directory so
// Node can load them. Other #src imports point at their source files.
const compileComponent = async (
  name: string,
  directory: string,
  css: string[],
) => {
  const source = await readFile(
    new URL(`components/${name}.astro`, sourceRoot),
    "utf8",
  );
  const compiled = transform(source, {
    internalURL: import.meta.resolve("astro/compiler-runtime"),
    resultScopedSlot: true,
    resolvePath: (specifier) => specifier,
  });
  css.push(...compiled.css);
  let code = transpile(
    compiled.code.replace(/^import "<stdin>\?astro&type=style[^"\n]*";$/gm, ""),
  );
  for (const [, specifier] of code.matchAll(/from "(#src\/[^"]+)"/g)) {
    const child = /^#src\/components\/([^/]+)\.astro$/.exec(specifier)?.[1];
    const target = child
      ? pathToFileURL((await compileComponent(child, directory, css)).path).href
      : new URL(specifier.slice("#src/".length), sourceRoot).href;
    code = code.replaceAll(`"${specifier}"`, JSON.stringify(target));
  }
  const path = join(directory, `${name}.mjs`);
  await writeFile(path, code);
  return { path, scripts: compiled.scripts };
};

const renderComponent = async (
  name: string,
  props: Record<string, unknown>,
) => {
  const directory = await mkdtemp(join(tmpdir(), "personnel-post-fixture-"));
  try {
    const css: string[] = [];
    const { path, scripts } = await compileComponent(name, directory, css);
    const { default: component } = await import(pathToFileURL(path).href);
    const container = await experimental_AstroContainer.create({
      resolve: async (id) => {
        const index = Number(
          new URL(id, "https://fixture.test").searchParams.get("index"),
        );
        const script = scripts[index];
        if (
          !id.includes("type=script") ||
          script?.type !== "inline" ||
          typeof script.code !== "string"
        ) {
          throw new Error(`Unexpected fixture asset: ${id}`);
        }
        return `data:text/javascript,${encodeURIComponent(transpile(script.code))}`;
      },
    });
    return `<style>${css.join("\n")}</style>${await container.renderToString(component, { props })}`;
  } finally {
    await rm(directory, { recursive: true });
  }
};

const detailedAction = {
  id: "detailed",
  labels: [{ text: "Adverse Action", tone: "warning", href: null }],
  details: {
    caseNumber: "PB 25-004",
    documentUrl: "https://example.org/license-action.pdf",
    endDate: "2026-02-03",
    allegation: "Recorded allegation",
    violation: "Recorded rule",
    finding: "Recorded finding",
    chiefAction: "Recorded chief action",
    sanction: "Recorded penalty",
  },
  action: "Suspension",
  actionDate: "2025-01-02",
  status: null,
  licenseId: "license-1",
  licenseType: "Peace Officer",
};

test("license history opens license action details on demand and separates findings from allegations", async ({
  page,
}) => {
  await page.setContent(
    await renderComponent("LicenseTimeline", {
      entries: [
        detailedAction,
        {
          ...detailedAction,
          id: "plain",
          labels: [],
          details: null,
          action: "Reprimand",
          actionDate: null,
        },
      ],
    }),
  );
  const items = page.locator(".license-timeline-item");
  await expect(items).toHaveCount(2);
  const detailed = items.filter({ hasText: "Suspension" });
  await expect(detailed).toHaveCount(1);
  for (const text of ["Jan 2, 2025", "Adverse Action", "Peace Officer"]) {
    await expect(detailed.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(
    detailed.getByRole("link", {
      name: "Source document",
      includeHidden: true,
    }),
  ).toHaveAttribute("href", "https://example.org/license-action.pdf");
  await expect(detailed.getByText("Recorded finding")).not.toBeVisible();
  await expect(detailed.getByText("Recorded allegation")).not.toBeVisible();
  await expect(detailed.locator("details a")).not.toBeVisible();
  const summary = detailed.locator("summary");
  await expect(summary).toContainText("Details");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(
    detailed.getByRole("link", { name: "Source document" }),
  ).toBeVisible();
  await expect(
    detailed.getByRole("link", { name: "Source document" }),
  ).toHaveAttribute("target", "_blank");
  for (const [term, value] of [
    ["Case number", "PB 25-004"],
    ["End date", "Feb 3, 2026"],
    ["Allegation", "Recorded allegation"],
    ["Rule violation", "Recorded rule"],
    ["Finding", "Recorded finding"],
    ["Chief's action", "Recorded chief action"],
    ["Penalty", "Recorded penalty"],
  ]) {
    const fact = detailed
      .locator(".license-action-detail-list > div")
      .filter({ has: page.getByText(term, { exact: true }) });
    await expect(fact.locator("dd")).toHaveText(value);
    await expect(fact.locator("dd")).toBeVisible();
  }
  await page.keyboard.press("Enter");
  await expect(detailed.getByText("Recorded finding")).not.toBeVisible();
  const plain = items.filter({ hasText: "Reprimand" });
  await expect(plain).toHaveCount(1);
  await expect(plain.locator("details")).toHaveCount(0);
  await expect(plain).not.toContainText(
    /Adverse Action|Case number|End date|Unknown|not available/,
  );
});

test("courses keep zero credits and omit absent fields", async ({ page }) => {
  await page.setContent(
    await renderComponent("PersonnelEducation", {
      records: [
        {
          id: "full",
          name: "First Course",
          completionDate: "2025-01-02",
          credits: "0",
          sponsorName: "Special Sponsor",
          sponsorInstructor: "Instructor Example",
        },
        {
          id: "bare",
          name: "Second Course",
          completionDate: null,
          credits: null,
          sponsorName: null,
          sponsorInstructor: null,
        },
      ],
    }),
  );
  const full = page.locator('[data-education-id="full"]');
  for (const [term, value] of [
    ["Completed", "Jan 2, 2025"],
    ["Credits", "0"],
    ["Sponsor", "Special Sponsor"],
    ["Instructor", "Instructor Example"],
  ]) {
    await expect(
      full.getByText(term, { exact: true }).locator("..").locator("dd"),
    ).toHaveText(value);
  }
  const bare = page.locator('[data-education-id="bare"]');
  await expect(bare).toContainText("Second Course");
  await expect(bare.locator("dt")).toHaveCount(0);
});

test("the profile shows no courses (owner, 2026-12-22) and the training pages list every one", async ({
  page,
}) => {
  const {
    rows: [person],
  } = await client.query<{ slug: string; courses: string[] }>(`
    select p.slug, array_agg(e.id order by e.completion_date desc nulls last, e.id) as courses
    from public.personnel p
    join public.personnel_education e on e.personnel_id = p.id
    join public.page_path person on person.entity_kind = 'Personnel'
      and person.entity_id = p.id
      and person.page_type = 'personnel' and person.status = 'published'
    group by p.id having count(*) between 101 and 150
    order by p.id limit 1
  `);
  expect(person).toBeTruthy();
  const shown = () =>
    page
      .locator("[data-education-id]")
      .evaluateAll((items) =>
        items.map((item) => item.getAttribute("data-education-id")),
      );
  await page.goto(`/personnel/${person.slug}/`, {
    waitUntil: "domcontentloaded",
  });
  // Courses live only on the Training sub-page (owner, 2026-12-22).
  expect(await shown()).toEqual([]);
  await expect(
    page.getByRole("heading", { name: "Education & training" }),
  ).toHaveCount(0);
  // The Training metric card shows the course count and links to the
  // training page, like the Reports card (owner, 2026-12-22).
  const base = `/personnel/${person.slug}/training/`;
  const card = page.locator(".entity-metric-cell").filter({
    has: page.locator(".ledger-label", { hasText: /^Training$/ }),
  });
  await expect(card.locator(".ledger-value")).toHaveText(
    person.courses.length.toLocaleString("en-US"),
  );
  await card.getByRole("link", { name: "View details" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}$`));
  // The page is titled "Training", the card's label (owner, 2026-12-22).
  await expect(page).toHaveTitle(/ Training \| PoliceConduct\.org$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    / Training$/,
  );
  await expect(
    page.locator("nav[aria-label='Breadcrumb'] [aria-current='page']"),
  ).toHaveText("Training");
  await expect(page.getByRole("searchbox", { name: /courses/i })).toHaveCount(
    0,
  );
  // The title arrives before the list does, so wait for the list itself.
  await expect.poll(shown).toEqual(person.courses.slice(0, 50));
  for (const number of [2, 3]) {
    await page
      .getByRole("navigation", { name: "Pagination" })
      .getByRole("link", { name: "Next" })
      .click();
    await expect(page).toHaveURL(new RegExp(`${base}page/${number}/$`));
    await expect(page).toHaveTitle(new RegExp(`Page ${number}`));
    await expect
      .poll(shown)
      .toEqual(person.courses.slice((number - 1) * 50, number * 50));
  }
  await expect(
    page
      .getByRole("navigation", { name: "Pagination" })
      .getByRole("link", { name: "Next" }),
  ).toHaveCount(0);
});

test("profile sections follow the owner's order", async ({ page }) => {
  const {
    rows: [person],
  } = await client.query<{ slug: string }>(`
    select p.slug from public.personnel p
    join public.page_path person on person.entity_kind = 'Personnel'
      and person.entity_id = p.id
      and person.page_type = 'personnel' and person.status = 'published'
    where exists (select 1 from public.civil_case_personnel cp
        join public.agency_personnel ap on ap.id = cp.agency_personnel_id
        where ap.personnel_id = p.id)
      and exists (select 1 from public.license l where l.personnel_id = p.id)
      and exists (select 1 from public.personnel_education e where e.personnel_id = p.id)
    order by p.id limit 1
  `);
  expect(person).toBeTruthy();
  await page.goto(`/personnel/${person.slug}/`, {
    waitUntil: "domcontentloaded",
  });
  // The person has cases and a license, so these three sections show;
  // courses are not on the profile (owner, 2026-12-22).
  const order = ["Agencies", "Civil Cases", "Licenses & certification"];
  const headings = (
    await page.locator(".personnel-section-grid h2").allTextContents()
  ).map((heading) => heading.trim());
  expect(headings.filter((heading) => order.includes(heading))).toEqual(order);
  expect(headings).not.toContain("Education & training");
});

test("live profile shows license action details", async ({ page }) => {
  const {
    rows: [person],
  } = await client.query<{
    slug: string;
    action: string;
    document_url: string;
  }>(`
    select p.slug, a.action, a.document_url
    from public.personnel p
    join public.license l on l.personnel_id = p.id
    join public.license_action a on a.license_id = l.id
    where a.document_url is not null
      and exists (select 1 from public.personnel_education e where e.personnel_id = p.id)
    order by p.id, a.id limit 1
  `);
  expect(person).toBeTruthy();
  await page.goto(`/personnel/${person.slug}/`, {
    waitUntil: "domcontentloaded",
  });
  const details = page
    .locator("#license-history .license-action-details")
    .filter({
      has: page.locator(`a[href=${JSON.stringify(person.document_url)}]`),
    })
    .first();
  await expect(details).toContainText(person.action);
  await expect(
    details.getByRole("link", {
      name: "Source document",
      includeHidden: true,
    }),
  ).toHaveAttribute("href", person.document_url);
});

test("live profile without courses omits the education section", async ({
  page,
}) => {
  const {
    rows: [person],
  } = await client.query<{ slug: string }>(`
    select p.slug from public.personnel p
    join public.page_path person on person.entity_kind = 'Personnel'
      and person.entity_id = p.id
      and person.page_type = 'personnel' and person.status = 'published'
    where exists (select 1 from public.agency_personnel ap where ap.personnel_id = p.id)
      and not exists (select 1 from public.personnel_education e where e.personnel_id = p.id)
      and not exists (select 1 from public.site_topic_page t
        where t.scope_path = person.path and t.scope_kind = 'personnel'
          and t.topic = 'training')
    order by p.id limit 1
  `);
  expect(person).toBeTruthy();
  const response = await page.goto(`/personnel/${person.slug}/`, {
    waitUntil: "domcontentloaded",
  });
  // The profile loaded, so the absent checks below mean something.
  expect(response?.ok()).toBe(true);
  await expect(page.locator(".entity-metric-cell").first()).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Education & training" }),
  ).toHaveCount(0);
  await expect(page.locator("[data-education-id]")).toHaveCount(0);
  // No training topic row: no Training metric card (owner, 2026-12-22).
  await expect(
    page.locator(".entity-metric-cell .ledger-label", {
      hasText: /^Training$/,
    }),
  ).toHaveCount(0);
});

test("license cards link the issuing authority when its page is published", async ({
  page,
}) => {
  const {
    rows: [published],
  } = await client.query<{ path: string; href: string; id: string }>(`
    select person.path, authority_page.path as href, l.id
    from public.license l
    join public.authority_license al on al.id = l.authority_license_id
    join public.page_path authority_page
      on authority_page.entity_kind = 'LicensingAuthority'
     and authority_page.entity_id = al.licensing_authority_id
     and authority_page.page_type = 'licensing_authority'
     and authority_page.status = 'published'
    join public.page_path person on person.entity_kind = 'Personnel'
      and person.entity_id = l.personnel_id
      and person.page_type = 'personnel' and person.status = 'published'
    order by l.id limit 1`);
  expect(published).toBeTruthy();
  await page.goto(published.path);
  await expect(
    page.locator(`#license-${published.id}`).getByRole("link", {
      name: /./,
    }),
  ).toHaveAttribute("href", published.href);
});
