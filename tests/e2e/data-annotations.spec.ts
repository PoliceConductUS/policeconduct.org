import { expect, test } from "./page-fixture";
import { withDb } from "../../src/lib/db.js";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "@astrojs/compiler-rs";
import ts from "typescript";
import { experimental_AstroContainer } from "astro/container";
import { annotationDisplay } from "../../src/lib/data/annotation-values.js";

test("personnel profiles show reported dates without calculated tenure", async ({
  page,
}) => {
  await page.goto("/personnel/james-markham-v-7635c7/");
  await expect(
    page.getByText("Total Time as Officer", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText(/Reported duration:/)).toHaveCount(0);
  await expect(page.locator(".personnel-profile-aside")).toBeVisible();
});

const ownPageType = {
  Agency: "agency",
  CivilCase: "civil_case",
  FederalAgency: "federal_agency",
  LicensingAuthority: "licensing_authority",
  LocationPath: "location",
  Personnel: "personnel",
  Review: "report",
};

test("record_url is set only for an attachment row with a published page", async () => {
  const { collectDataAnnotations } =
    await import("../../src/lib/data/data-annotations");
  await withDb(async (client) => {
    const entries = await collectDataAnnotations(client);
    const published = new Set(
      (
        await client.query<{
          entity_kind: string;
          entity_id: string;
          page_type: string;
        }>(
          "select entity_kind, entity_id, page_type from public.page_path where status = 'published'",
        )
      ).rows.map(
        (row) => `${row.entity_kind}:${row.entity_id}:${row.page_type}`,
      ),
    );
    for (const entry of entries) {
      const pageType =
        ownPageType[entry.entity_kind as keyof typeof ownPageType];
      const reached = published.has(
        `${entry.entity_kind}:${entry.canonical_id}:${pageType}`,
      );
      expect(entry.record_url !== null).toBe(reached);
    }
    const authorityPaths = (
      await client.query<{ path: string }>(
        "select path from public.page_path where page_type = 'licensing_authority' and status = 'published'",
      )
    ).rows.map((row) => `${row.path}data-annotations/`);
    // An authority's page lists no annotations; its annotations link to the
    // data-annotations page under its published path.
    for (const entry of entries.filter(
      (entry) => entry.entity_kind === "LicensingAuthority",
    ))
      expect(
        entry.record_url === null || authorityPaths.includes(entry.record_url),
      ).toBe(true);
  });
});

test("site_annotation returns no link url for an unreached page or a page/N/ URL", async () => {
  await withDb(async (client) => {
    const published = new Set(
      (
        await client.query<{ path: string }>(
          "select path from public.page_path where status = 'published'",
        )
      ).rows.map((row) => row.path),
    );
    const annotations = (
      await client.query<{ links: { url: string | null }[] | null }>(
        "select links from public.site_annotation where links is not null",
      )
    ).rows;
    expect(annotations.length).toBeGreaterThan(0);
    for (const { links } of annotations)
      for (const { url } of links ?? []) {
        if (url === null) continue;
        expect(url).not.toMatch(/\/page\/\d+\//);
        expect(published.has(url.split("#")[0])).toBe(true);
      }
  });
});

test("the conventional favicon URL serves the existing icon", async ({
  request,
}) => {
  const response = await request.get("/favicon.ico");
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/");
  expect((await response.body()).length).toBeGreaterThan(0);
});

test("agency email lists render individual addresses without pairing them with a name", async ({
  page,
}) => {
  const agencies = await withDb(
    async (client) =>
      (
        await client.query(
          `select a.contact_email, a.contact_name, lp.path || a.slug || '/' as path from public.agency a join public.location_path lp on lp.location_path_id=a.location_path_id where a.contact_email like '%;%' and a.contact_name is not null and exists (select 1 from public.page_path p where p.entity_kind='Agency' and p.page_type='agency' and p.entity_id=a.id and p.status='published') order by a.id limit 1`,
        )
      ).rows,
  );
  expect(agencies).toHaveLength(1);
  const agency = agencies[0];
  await page.goto(agency.path);
  const addresses = agency.contact_email
    .split(";")
    .map((value: string) => value.trim());
  const contacts = page.locator(".entity-contact-email");
  await expect(contacts.locator("a")).toHaveCount(addresses.length);
  for (const address of addresses)
    await expect(contacts.locator(`a[href="mailto:${address}"]`)).toHaveText(
      address,
    );
  await expect(page.locator(".entity-contact-person a")).toHaveCount(0);
  const nodes = await page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((scripts) =>
      scripts.flatMap((script) => {
        const data = JSON.parse(script.textContent || "{}");
        return data["@graph"] || [data];
      }),
    );
  expect(
    nodes.find((node) => node["@type"] === "GovernmentOrganization").email,
  ).toEqual(addresses);
});

test("active native annotations render in the public index and CSV", async ({
  page,
  request,
}) => {
  const { collectDataAnnotations } =
    await import("../../src/lib/data/data-annotations");
  const entries = await withDb(collectDataAnnotations);
  expect(entries.length).toBeGreaterThan(0);
  await page.goto("/data-annotations/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex,follow",
  );
  await expect(page.locator("main")).not.toHaveAttribute("data-pagefind-body");
  await expect(page.locator("main")).toHaveAttribute(
    "data-pagefind-ignore",
    "all",
  );
  await expect(page.locator('footer a[href="/data-annotations/"]')).toHaveText(
    "Data annotations",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Data annotations",
  );

  const rows = page.locator("main table tbody tr");
  await expect(rows).toHaveCount(Math.min(entries.length, 50));
  await expect(rows.first()).toContainText(entries[0].message);
  await expect(rows.first()).toContainText(entries[0].source_record_id);
  const csv = await request.get("/data-annotations/data.csv");
  expect(csv.ok()).toBe(true);
  const exported = await csv.text();
  expect(exported).toContain(entries[0].message.replaceAll('"', '""'));
  expect(
    entries.filter(
      (entry) =>
        entry.type === "correction" &&
        [
          "latitude",
          "longitude",
          "parent_federal_agency_id",
          "location_path_id",
        ].includes(entry.field),
    ),
  ).toHaveLength(0);
});

const renderAnnotationFixture = async (
  componentPath: string,
  pagePath: string,
  entries: unknown[],
  rejectAnnotationLoad = false,
) => {
  const directory = await mkdtemp(join(tmpdir(), "annotation-shell-"));
  try {
    const compile = async (
      name: string,
      source: string,
      resolvePath: (specifier: string) => string,
    ) => {
      const compiled = transform(
        source.replace(
          /(["'])(#src\/[^"']+)\1/g,
          (_match, quote, id) => `${quote}${resolvePath(id)}${quote}`,
        ),
        {
          internalURL: import.meta.resolve("astro/compiler-runtime"),
          resultScopedSlot: true,
          resolvePath,
        },
      );
      const path = join(directory, `${name}.mjs`);
      await writeFile(
        path,
        ts.transpile(compiled.code, {
          target: ts.ScriptTarget.ESNext,
          module: ts.ModuleKind.ESNext,
        }),
      );
      return pathToFileURL(path).href;
    };
    // Render actual components; substitute unrelated chrome and database I/O
    // so synthetic evidence never enters a database.
    const chrome = await compile("chrome", "<slot />", (id) => id);
    const notes = await compile(
      "notes",
      await readFile(
        new URL("../../src/components/DataAnnotations.astro", import.meta.url),
        "utf8",
      ),
      (id) =>
        id === "#src/lib/data/annotation-values.js"
          ? new URL("../../src/lib/data/annotation-values.js", import.meta.url)
              .href
          : id,
    );
    await writeFile(join(directory, "entries.json"), JSON.stringify(entries));
    const loaderPath = join(directory, "loader.mjs");
    await writeFile(
      loaderPath,
      rejectAnnotationLoad
        ? 'export const loadDataAnnotations = async () => []; throw new Error("Shared chrome must not depend on record annotations");'
        : 'import entries from "./entries.json" with { type: "json" }; export const loadDataAnnotations = async () => entries;',
    );
    const loader = pathToFileURL(loaderPath).href;
    const shell = await compile(
      "shell",
      await readFile(
        new URL(`../../${componentPath}`, import.meta.url),
        "utf8",
      ),
      (id) =>
        id === "#src/lib/data/data-annotations.js"
          ? loader
          : id === "#src/components/DataAnnotations.astro"
            ? notes
            : id === "#src/lib/data/search-states.js"
              ? new URL(
                  "../../scripts/search-states-fixture.mjs",
                  import.meta.url,
                ).href
              : id.startsWith("#src/")
                ? chrome
                : id,
    );
    const { default: component } = await import(shell);
    const container = await experimental_AstroContainer.create();
    return await container.renderToString(component, {
      props: {
        title: "Fixture",
        pagePath,
        recordPath: pagePath,
        breadcrumbs: [],
        heading: "Fixture",
      },
      slots: { default: "<p>Listing content</p>" },
    });
  } finally {
    await rm(directory, { recursive: true });
  }
};

test("shared chrome renders without any record-annotation dependency", async () => {
  const html = await renderAnnotationFixture(
    "src/layouts/PageShell.astro",
    "/tx/licensing-authority/data-annotations/",
    [],
    true,
  );
  expect(html).toContain("Listing content");
  expect(html).not.toContain("Source data annotations");
});

for (const [type, label] of [
  ["warning", "Warning"],
  ["error", "Data error"],
  ["correction", "Correction"],
]) {
  test(`record-page ${type} annotations show only their label and message`, async ({
    page,
  }) => {
    await page.setContent(
      await renderAnnotationFixture(
        "src/components/RecordDataNotes.astro",
        "/personnel/synthetic/",
        [
          {
            field: "end_date",
            value: "reported-value-1999",
            type,
            message: "Synthetic finding",
            source_namespace: "synthetic.provider",
            source_record_id: "synthetic-source",
            record_url: "/personnel/synthetic/",
            ...(type === "correction"
              ? { replacement_value: "replacement-value-2001" }
              : {}),
            evidence: [{ note: "synthetic-evidence-text" }],
          },
        ],
      ),
    );
    const annotations = page.getByRole("region", {
      name: "Source data annotations",
    });
    await expect(annotations.locator("li")).toHaveText(
      `${label}: Synthetic finding`,
    );
    await expect(annotations.locator("details")).toHaveCount(0);
  });
}

test("record-page excluded_records annotations show the type label and stored message without the field name or JSON value", async ({
  page,
}) => {
  await page.setContent(
    await renderAnnotationFixture(
      "src/components/RecordDataNotes.astro",
      "/tx/licensing-authority/",
      [
        {
          field: "excluded_records",
          value: { key: "509914", kind: "Agency" },
          type: "warning",
          message: "Explicitly excluded Agency: placeholder address.",
          source_namespace: "synthetic.provider",
          source_record_id: "509914",
          record_url: "/tx/licensing-authority/",
        },
      ],
    ),
  );
  const annotations = page.getByRole("region", {
    name: "Source data annotations",
  });
  await expect(annotations.locator("li")).toHaveText(
    /^\s*Warning:\s*Explicitly excluded Agency: placeholder address\.\s*$/,
  );
  await expect(annotations).toContainText("Data annotations");
  await expect(annotations).not.toContainText("excluded_records");
  await expect(annotations).not.toContainText("509914");
});

// The CSV has 9 columns. Each row is [source_record_id, record_url].
const csvRecordLinks = (csv: string) => {
  const cells = [...csv.matchAll(/"((?:[^"]|"")*)"/g)].map((match) =>
    match[1].replaceAll('""', '"'),
  );
  expect(cells.length % 9).toBe(0);
  return Array.from({ length: cells.length / 9 }, (_, row) => [
    cells[row * 9 + 1],
    cells[row * 9 + 2],
  ]);
};

test("licensing authority pages list no annotations and link to their paginated data-annotations page", async ({
  page,
  request,
}) => {
  const { collectDataAnnotations } =
    await import("../../src/lib/data/data-annotations");
  const filed = (await withDb(collectDataAnnotations)).filter(
    (entry) => entry.entity_kind === "LicensingAuthority",
  );
  for (const entry of filed)
    expect(entry.record_url).toMatch(
      /^\/[a-z-]+\/licensing-authority\/data-annotations\/$/,
    );
  const match = [...Map.groupBy(filed, (entry) => entry.record_url!)].find(
    ([, entries]) => entries.length > 50,
  );
  expect(
    match,
    "local data needs an authority with more than 50 annotations filed on it",
  ).toBeDefined();
  const [subpageUrl, entries] = match!;
  const authorityUrl = subpageUrl.slice(0, -"data-annotations/".length);
  await page.goto(authorityUrl);
  await expect(
    page.getByRole("region", { name: "Source data annotations" }),
  ).toHaveCount(0);
  await expect(page.locator(`main a[href="${subpageUrl}"]`)).toHaveCount(1);
  await expect(page.locator(`main a[href="${subpageUrl}"]`)).toHaveText(
    "Source data annotations and downloads",
  );
  await page.goto(subpageUrl);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    ": data annotations",
  );
  await expect(page.locator("main table tbody tr")).toHaveCount(50);
  await expect(
    page.locator(
      'nav[aria-label="Data annotations pages"] a[href$="/page/2/"]',
    ),
  ).toHaveCount(1);
  await expect(
    page.locator('nav[aria-label="Filter data annotations"]'),
  ).toHaveCount(1);
  const links = csvRecordLinks(
    await (await request.get(`${subpageUrl}data.csv`)).text(),
  );
  for (const entry of entries)
    expect(
      links.some(
        ([sourceRecordId, recordUrl]) =>
          sourceRecordId === entry.source_record_id && recordUrl === subpageUrl,
      ),
      `CSV row for ${entry.source_record_id}`,
    ).toBe(true);
});

test("authority data-annotations index lists only annotations on that authority and exports them all", async ({
  page,
  request,
}) => {
  const { collectDataAnnotations } =
    await import("../../src/lib/data/data-annotations");
  const entries = await withDb(collectDataAnnotations);
  const owned = entries.filter(
    (entry) => entry.entity_kind === "LicensingAuthority" && entry.record_url,
  );
  expect(owned.length).toBeGreaterThan(0);
  const index = owned[0].record_url!;
  const annotations = owned.filter((entry) => entry.record_url === index);
  await page.goto(index);
  await expect(page.locator("main table tbody tr")).toHaveCount(
    Math.min(50, annotations.length),
  );
  await expect(
    page.getByRole("region", { name: "Source data annotations" }),
  ).toHaveCount(0);
  const csv = await request.get(`${index}data.csv`);
  expect(csv.ok()).toBe(true);
  const exported = await csv.text();
  for (const annotation of annotations)
    expect(exported).toContain(annotation.source_record_id);
});

test("record notes select only their exact canonical path and omit an empty section", async () => {
  const entry = {
    field: "end_date",
    value: "invalid",
    type: "warning",
    message: "Matching record finding",
    source_namespace: "synthetic.provider",
    source_record_id: "synthetic-source",
    record_url: "/tx/licensing-authority/",
  };
  const html = await renderAnnotationFixture(
    "src/components/RecordDataNotes.astro",
    "/tx/licensing-authority/",
    [
      entry,
      {
        ...entry,
        message: "Other record finding",
        record_url: "/or/licensing-authority/",
      },
    ],
  );
  expect(html).toContain("Matching record finding");
  expect(html).not.toContain("Other record finding");
  const empty = await renderAnnotationFixture(
    "src/components/RecordDataNotes.astro",
    "/tx/licensing-authority/",
    [{ ...entry, record_url: "/tx/licensing-authority/data-annotations/" }],
  );
  expect(empty).not.toContain("Source data annotations");
});

test("canonical record pages explicitly render their collected source notes", async ({
  page,
}) => {
  const { collectDataAnnotations } =
    await import("../../src/lib/data/data-annotations");
  const entries = await withDb(collectDataAnnotations);
  const recordEntries = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) {
    if (
      entry.record_url &&
      !entry.record_url.endsWith("/data-annotations/") &&
      entry.entity_kind !== "LicensingAuthority" &&
      !recordEntries.has(entry.entity_kind)
    )
      recordEntries.set(entry.entity_kind, entry);
  }
  expect(recordEntries.size).toBeGreaterThan(0);
  for (const entry of recordEntries.values()) {
    await page.goto(entry.record_url!);
    const annotations = page.getByRole("region", {
      name: "Source data annotations",
    });
    await expect(annotations).toHaveCount(1);
    await expect(annotations).toContainText(annotationDisplay(entry).message);
  }
});

test("location findings link only to built location pages and otherwise carry no link", async () => {
  const { collectDataAnnotations } =
    await import("../../src/lib/data/data-annotations");
  await withDb(async (client) => {
    const entries = await collectDataAnnotations(client);
    const locations = entries.filter(
      (entry) => entry.entity_kind === "LocationPath",
    );
    expect(locations.length).toBeGreaterThan(0);
    const paths = new Set(
      (
        await client.query(
          "select path from public.page_path where page_type='location' and status='published'",
        )
      ).rows.map((row) => row.path),
    );
    for (const entry of locations) {
      expect(entry.record_url === null || paths.has(entry.record_url)).toBe(
        true,
      );
    }
  });
});
