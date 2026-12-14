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

const courses = Array.from({ length: 12 }, (_, index) => ({
  id: `course-${index}`,
  name: index === 11 ? "Late Search Target" : `Course ${index}`,
  completionDate: index === 0 ? "2025-01-02" : null,
  credits: index === 0 ? "0" : null,
  sponsorName: index === 11 ? "Special Sponsor" : null,
  sponsorInstructor: index === 11 ? "Instructor Example" : null,
}));

test("education browses ten records, searches the full collection, and preserves zero credits", async ({
  page,
}) => {
  await page.setContent(
    await renderComponent("PersonnelEducation", { records: courses }),
  );
  await expect(page.locator("[data-education-id]:visible")).toHaveCount(10);
  await expect(
    page
      .locator('[data-education-id="course-0"]')
      .getByText("Credits", { exact: true })
      .locator("..")
      .locator("dd"),
  ).toHaveText("0");
  await expect(page.locator('[data-education-id="course-0"]')).toContainText(
    "Jan 2, 2025",
  );
  const search = page.getByRole("searchbox", { name: /Search courses/i });
  await search.fill("late search target");
  await expect(page.locator('[data-education-id="course-11"]')).toBeVisible();
  await expect(page.locator("[data-education-status]")).toHaveText(
    "Showing 1–1 of 1 courses",
  );
  await search.fill("special sponsor");
  await expect(page.locator("[data-education-id]:visible")).toHaveCount(1);
  await expect(page.locator('[data-education-id="course-11"]')).toBeVisible();
  await search.fill("instructor example");
  await expect(page.locator('[data-education-id="course-11"]')).toBeVisible();
  await search.fill("absent course");
  await expect(page.getByText("No matching courses.")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.locator("[data-education-id]:visible")).toHaveCount(10);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator("[data-education-id]:visible")).toHaveCount(2);
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.locator("[data-education-id]:visible")).toHaveCount(10);
});

test("education remains fully readable without JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.setContent(
      await renderComponent("PersonnelEducation", { records: courses }),
    );
    await expect(page.locator("[data-education-id]:visible")).toHaveCount(12);
  } finally {
    await context.close();
  }
});

test("live profile shows license action details and every education record", async ({
  page,
}) => {
  const {
    rows: [person],
  } = await client.query<{
    slug: string;
    action: string;
    document_url: string;
    education_count: string;
  }>(`
    select p.slug, a.action, a.document_url,
      (select count(*) from public.personnel_education e where e.personnel_id = p.id) as education_count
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
  await expect(page.locator("[data-education-id]")).toHaveCount(
    Number(person.education_count),
  );
});

test("live profile without courses omits the education section", async ({
  page,
}) => {
  const {
    rows: [person],
  } = await client.query<{ slug: string }>(`
    select p.slug from public.personnel p
    where exists (select 1 from public.agency_personnel ap where ap.personnel_id = p.id)
      and not exists (select 1 from public.personnel_education e where e.personnel_id = p.id)
    order by p.id limit 1
  `);
  expect(person).toBeTruthy();
  await page.goto(`/personnel/${person.slug}/`, {
    waitUntil: "domcontentloaded",
  });
  await expect(
    page.getByRole("heading", { name: "Education & training" }),
  ).toHaveCount(0);
  await expect(page.locator("[data-education-id]")).toHaveCount(0);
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
