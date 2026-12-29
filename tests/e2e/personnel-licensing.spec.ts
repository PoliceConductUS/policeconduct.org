import { expect, test } from "./page-fixture";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { transform } from "@astrojs/compiler-rs";
import dotenv from "dotenv";
import { Client } from "pg";
import ts from "typescript";
import { experimental_AstroContainer } from "astro/container";
import type {
  License,
  LicenseTimelineEntry,
} from "../../src/lib/data/licensing";

let sortLicenseTimeline: typeof import("../../src/lib/data/licensing").sortLicenseTimeline;
let client: Client;

test.beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  dotenv.config({ path: ".env", override: true, quiet: true });
  if (databaseUrl !== undefined) process.env.DATABASE_URL = databaseUrl;
  ({ sortLicenseTimeline } = await import("../../src/lib/data/licensing"));
  client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  // This file only reads the database.
  await client.query("set default_transaction_read_only = on");
});

test.afterAll(async () => {
  await client.end();
});

const renderLicenseCards = async (licenses: License[]) => {
  const source = await readFile(
    new URL(
      "../../src/components/PersonnelLicenseCards.astro",
      import.meta.url,
    ),
    "utf8",
  );
  const compiled = transform(source, {
    internalURL: import.meta.resolve("astro/compiler-runtime"),
    resultScopedSlot: true,
    resolvePath: (specifier) => specifier,
  });
  const code = ts.transpile(
    compiled.code
      // The fixture renders markup only; the component's styles are not loaded.
      .replace(/^import "<stdin>\?astro&type=style[^"\n]*";$/gm, "")
      .replaceAll(
        "#src/lib/format.js",
        pathToFileURL(
          fileURLToPath(new URL("../../src/lib/format.js", import.meta.url)),
        ).href,
      ),
    { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
  );
  const directory = await mkdtemp(join(tmpdir(), "license-cards-fixture-"));
  try {
    const path = join(directory, "cards.mjs");
    await writeFile(path, code);
    const { default: component } = await import(pathToFileURL(path).href);
    const container = await experimental_AstroContainer.create();
    return await container.renderToString(component, { props: { licenses } });
  } finally {
    await rm(directory, { recursive: true });
  }
};

const entry = (
  id: string,
  actionDate: string | null,
): LicenseTimelineEntry => ({
  id,
  labels: [],
  details: null,
  action: "Fixture action",
  actionDate,
  status: null,
  licenseId: "fixture-license",
  licenseType: "Fixture License",
});

test("license cards show stored values, the authority link and the license anchor", async ({
  page,
}) => {
  await page.setContent(
    await renderLicenseCards([
      {
        id: "fixture-linked",
        licenseType: "fixture PEACE officer",
        status: "aCtive - Fixture",
        firstAwarded: "2020-03-04",
        authority: {
          id: "fixture-authority",
          name: "Fixture Standards Board",
          abbreviation: "FSB",
          website: "https://example.invalid/board",
          href: "/zz/licensing-authority/",
        },
      },
      {
        id: "fixture-unlinked",
        licenseType: "Fixture Jailer",
        status: null,
        firstAwarded: null,
        authority: null,
      },
    ]),
  );

  const linked = page.locator("#license-fixture-linked");
  await expect(linked.getByRole("heading", { level: 3 })).toHaveText(
    "fixture PEACE officer",
  );
  // The status shows as stored, in a pill that is not marked active.
  const pill = linked.locator(".personnel-status-pill");
  await expect(pill).toHaveCount(1);
  await expect(pill).toHaveText("aCtive - Fixture");
  await expect(pill).not.toHaveClass(/personnel-status-pill--active/);
  await expect(linked.getByText("Issued by", { exact: true })).toHaveCount(1);
  await expect(linked.getByRole("link", { name: "FSB" })).toHaveAttribute(
    "href",
    "/zz/licensing-authority/",
  );

  // No stored status: no pill. No recorded authority: no "Issued by".
  const unlinked = page.locator("#license-fixture-unlinked");
  await expect(unlinked.getByRole("heading", { level: 3 })).toHaveText(
    "Fixture Jailer",
  );
  await expect(unlinked.locator(".personnel-status-pill")).toHaveCount(0);
  await expect(unlinked.getByText("Status", { exact: true })).toHaveCount(0);
  await expect(unlinked.getByText("Issued by", { exact: true })).toHaveCount(0);
  await expect(unlinked.getByRole("link")).toHaveCount(0);
});

test("the timeline is newest first across licenses, ties go by record id and undated entries are last", () => {
  const sorted = sortLicenseTimeline([
    entry("undated-b", null),
    entry("tie-b", "2024-05-06"),
    entry("oldest", "2019-01-02"),
    entry("undated-a", null),
    entry("tie-a", "2024-05-06"),
    entry("newest", "2025-07-08"),
    entry("tie-c", "2024-05-06"),
  ]);
  expect(sorted.map((item) => item.id)).toEqual([
    "newest",
    "tie-a",
    "tie-b",
    "tie-c",
    "oldest",
    "undated-a",
    "undated-b",
  ]);
});

test("an action date that does not parse fails and names the license action", () => {
  expect(() =>
    sortLicenseTimeline([
      entry("fixture-good-date", "2024-05-06"),
      entry("fixture-bad-date", "not a date"),
    ]),
  ).toThrow(
    "LicenseAction fixture-bad-date has an action_date that does not parse: not a date",
  );
});

// The licenses and license actions a personnel page must show, read from the
// stored rows in the order the page promises. The page is rendered by the
// development server, so this file never fills the loader's process-wide
// cache that tests/e2e/personnel-post-data.spec.ts depends on being empty.
const storedLicensing = async (personnelId: string) => {
  const { rows: licenses } = await client.query<{
    id: string;
    license_type: string;
    status: string | null;
    authority_label: string;
    authority_href: string | null;
  }>(
    `select l.id, al.name as license_type, l.status,
       coalesce(nullif(la.abbreviation, ''), la.name) as authority_label,
       page.path as authority_href
     from public.license l
     join public.authority_license al on al.id = l.authority_license_id
     join public.licensing_authority la on la.id = al.licensing_authority_id
     left join public.page_path page
       on page.entity_kind = 'LicensingAuthority'
      and page.entity_id = la.id
      and page.page_type = 'licensing_authority'
      and page.status = 'published'
     where l.personnel_id = $1
     order by l.first_awarded desc nulls last, al.name, l.id`,
    [personnelId],
  );
  const { rows: actions } = await client.query<{
    action: string;
    license_type: string;
    status: string | null;
  }>(
    `select a.action, al.name as license_type, a.status
     from public.license_action a
     join public.license l on l.id = a.license_id
     join public.authority_license al on al.id = l.authority_license_id
     where l.personnel_id = $1
     order by a.action_date desc nulls last, a.id collate "C"`,
    [personnelId],
  );
  return { licenses, actions };
};

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

test("a personnel page shows each license as stored and its license history newest first, ties by record id", async ({
  page,
}) => {
  // A published person with license actions on the same date under two or
  // more licenses, so the merged order and the id tie-break both show.
  const {
    rows: [person],
  } = await client.query<{ personnel_id: string; path: string }>(`
    select l.personnel_id, page.path
    from public.license l
    join public.license_action a on a.license_id = l.id
    join public.page_path page
      on page.page_type = 'personnel'
     and page.entity_kind = 'Personnel'
     and page.entity_id = l.personnel_id
     and page.status = 'published'
    where a.action_date is not null
    group by l.personnel_id, page.path, a.action_date
    having count(distinct l.id) > 1
    order by l.personnel_id limit 1
  `);
  expect(person).toBeTruthy();
  const { licenses, actions } = await storedLicensing(person.personnel_id);
  expect(licenses.length).toBeGreaterThan(1);

  await page.goto(person.path);

  const cards = page.locator(".personnel-license-card");
  await expect(cards).toHaveCount(licenses.length);
  expect(
    await cards.evaluateAll((nodes) => nodes.map((node) => node.id)),
  ).toEqual(licenses.map((license) => `license-${license.id}`));
  for (const license of licenses) {
    const card = page.locator(`[id="license-${license.id}"]`);
    await expect(card.getByRole("heading", { level: 3 })).toHaveText(
      license.license_type,
    );
    const pill = card.locator(".personnel-status-pill");
    if (license.status === null) {
      await expect(pill).toHaveCount(0);
    } else {
      await expect(pill).toHaveText(license.status);
      await expect(pill).not.toHaveClass(/personnel-status-pill--active/);
    }
    await expect(card.getByText("Issued by", { exact: true })).toHaveCount(1);
    await expect(card).toContainText(license.authority_label);
    const link = card.getByRole("link");
    if (license.authority_href === null) {
      await expect(link).toHaveCount(0);
    } else {
      await expect(link).toHaveText(license.authority_label);
      await expect(link).toHaveAttribute("href", license.authority_href);
      expect(license.authority_href).toMatch(/\/licensing-authority\/$/);
      expect((await page.request.get(license.authority_href)).ok()).toBe(true);
    }
  }

  const history = page.locator("#license-history");
  expect(
    (await history.locator(".license-timeline-action").allTextContents()).map(
      oneLine,
    ),
  ).toEqual(actions.map((action) => oneLine(action.action)));
  expect(
    (await history.locator(".license-timeline-meta").allTextContents()).map(
      oneLine,
    ),
  ).toEqual(
    actions.map((action) =>
      oneLine(
        action.status
          ? `${action.license_type} · ${action.status}`
          : action.license_type,
      ),
    ),
  );
});

test("a personnel page shows the first 8 license events before the disclosure", async ({
  page,
}) => {
  // A published person with more than 8 license actions.
  const {
    rows: [person],
  } = await client.query<{ personnel_id: string; path: string }>(`
    select l.personnel_id, page.path
    from public.license l
    join public.license_action a on a.license_id = l.id
    join public.page_path page
      on page.page_type = 'personnel'
     and page.entity_kind = 'Personnel'
     and page.entity_id = l.personnel_id
     and page.status = 'published'
    group by l.personnel_id, page.path
    having count(a.id) > 8
    order by count(a.id), l.personnel_id limit 1
  `);
  expect(person).toBeTruthy();
  const { actions } = await storedLicensing(person.personnel_id);

  await page.goto(person.path);

  const history = page.locator("#license-history");
  const shown = history.locator(".license-timeline-action");
  await expect(shown).toHaveCount(actions.length);
  expect((await shown.allTextContents()).map(oneLine)).toEqual(
    actions.map((action) => oneLine(action.action)),
  );
  const disclosure = history.locator(".license-timeline-more details");
  await expect(disclosure).toHaveCount(1);
  await expect(disclosure).not.toHaveAttribute("open", "");
  await expect(disclosure.locator("summary")).toHaveText(
    `Show all ${actions.length} license events`,
  );
  // The first 8 are outside the disclosure; the rest are inside it.
  await expect(
    history.locator(".license-timeline-more .license-timeline-action"),
  ).toHaveCount(actions.length - 8);
  await expect(shown.nth(7)).toBeVisible();
  await expect(shown.nth(8)).toBeHidden();
  await disclosure.locator("summary").click();
  await expect(shown.nth(8)).toBeVisible();
});
