import { expect, test } from "@playwright/test";
import dotenv from "dotenv";
import { Client } from "pg";
import { buildBeatMap } from "../../src/lib/data/arrest-beats.js";
const boundary = {
  code: "21",
  name: "21",
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [-97, 32],
        [-96, 32],
        [-96, 33],
        [-97, 32],
      ],
    ],
  },
};
test("beat counts come from the rows", () => {
  const map = buildBeatMap([{ ...boundary, count: 3 }]);
  expect(map.beats.map((b) => [b.name, b.count])).toEqual([["21", 3]]);
  expect(Object.keys(map)).toEqual(["beats"]);
});
test("a beat row with a bad count or boundary fails with a named error", () => {
  expect(() => buildBeatMap([{ ...boundary, count: 0 }])).toThrow(
    new Error("Invalid arrest beat count 21"),
  );
  expect(() => buildBeatMap([{ ...boundary, count: 1.5 }])).toThrow(
    new Error("Invalid arrest beat count 21"),
  );
  expect(() =>
    buildBeatMap([
      {
        ...boundary,
        geometry: { type: "Point", coordinates: [0, 0] },
        count: 1,
      },
    ]),
  ).toThrow(new Error("Invalid arrest beat boundary 21"));
  expect(() =>
    buildBeatMap([{ name: "21", geometry: boundary.geometry, count: 1 }]),
  ).toThrow(new Error("Invalid arrest beat boundary"));
  expect(() => buildBeatMap([{ ...boundary, name: "", count: 1 }])).toThrow(
    new Error("Invalid arrest beat boundary"),
  );
});
test("beat rows whose counts sum to any number do not fail", () => {
  expect(
    buildBeatMap([
      { ...boundary, count: 7 },
      { ...boundary, code: "22", name: "22", count: 40 },
    ]).beats.map((b) => b.count),
  ).toEqual([7, 40]);
});
test("beat rows from the view are joined, checked and put in beat-code order", async () => {
  const configuredDatabaseUrl = process.env.DATABASE_URL;
  dotenv.config({ path: ".env", override: true, quiet: true });
  if (configuredDatabaseUrl !== undefined)
    process.env.DATABASE_URL = configuredDatabaseUrl;
  const { beatMapFromRows } =
    await import("../../src/lib/data/arrest-profiles");
  const row = (code: string, arrest_count: number) => ({
    bucket: `beat-${code}`,
    arrest_count,
    code,
    name: `Beat ${code}`,
    geometry: boundary.geometry,
  });
  const map = beatMapFromRows([row("22", 4), row("9", 2), row("21", 3)]);
  expect(map!.beats.map((b) => [b.code, b.name, b.count, b.geometry])).toEqual([
    ["9", "Beat 9", 2, boundary.geometry],
    ["21", "Beat 21", 3, boundary.geometry],
    ["22", "Beat 22", 4, boundary.geometry],
  ]);
  expect(() =>
    beatMapFromRows([
      row("21", 3),
      {
        bucket: "beat-gone",
        arrest_count: 1,
        code: null,
        name: null,
        geometry: null,
      },
    ]),
  ).toThrow(
    new Error("Missing police beat for arrest breakdown row beat-gone"),
  );
  expect(beatMapFromRows([])).toBeUndefined();
});
test("label anchors stay inside concave boundaries and outside holes", () => {
  const concave = {
    ...boundary,
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [3, 4],
          [3, 1],
          [1, 1],
          [1, 4],
          [0, 4],
          [0, 0],
        ],
      ],
    },
  };
  const [lat, lng] = buildBeatMap([{ ...concave, count: 1 }]).beats[0].anchor;
  expect(lat > 0 && lat < 4 && lng > 0 && lng < 4).toBe(true);
  expect(lat < 1 || lng < 1 || lng > 3).toBe(true);
  const donut = {
    ...boundary,
    geometry: {
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [0, 0],
            [4, 0],
            [4, 4],
            [0, 4],
            [0, 0],
          ],
          [
            [1, 1],
            [3, 1],
            [3, 3],
            [1, 3],
            [1, 1],
          ],
        ],
      ],
    },
  };
  const [holeLat, holeLng] = buildBeatMap([{ ...donut, count: 1 }]).beats[0]
    .anchor;
  expect(holeLat < 1 || holeLat > 3 || holeLng < 1 || holeLng > 3).toBe(true);
});

test("map shows permanent beat names/counts and preserves a no-JavaScript count list", async ({
  page,
  browser,
}, testInfo) => {
  const { readFile, mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const { transform } = await import("@astrojs/compiler-rs");
  const { default: ts } = await import("typescript");
  const { experimental_AstroContainer } = await import("astro/container");
  const compiled = transform(
    (await readFile("src/components/ArrestBeatMap.astro", "utf8")).replace(
      'import "leaflet/dist/leaflet.css";',
      "",
    ),
    {
      internalURL: import.meta.resolve("astro/compiler-runtime"),
      resultScopedSlot: true,
      resolvePath: (specifier) =>
        specifier.startsWith("#src/")
          ? new URL(`../../src/${specifier.slice(5)}`, import.meta.url).href
          : specifier,
    },
  );
  const dir = await mkdtemp(join(tmpdir(), "beat-map-render-"));
  try {
    const path = join(dir, "component.mjs");
    await writeFile(
      path,
      ts.transpile(
        compiled.code
          .replace(/^import "<stdin>\?astro&type=style[^"\n]*";$/gm, "")
          .replace(/^import "leaflet\/dist\/leaflet.css";$/gm, "")
          .replace(/(["'])#src\/([^"']+)\1/g, (_match, _quote, path) =>
            JSON.stringify(new URL(`../../src/${path}`, import.meta.url).href),
          ),
        { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
      ),
    );
    const { default: component } = await import(pathToFileURL(path).href);
    const container = await experimental_AstroContainer.create({
      resolve: async (id) => {
        const index = Number(
          new URL(id, "https://fixture.test").searchParams.get("index"),
        );
        const script = compiled.scripts[index];
        if (
          !script ||
          script.type !== "inline" ||
          typeof script.code !== "string"
        )
          throw new Error("Unexpected component script");
        return `data:text/javascript,${encodeURIComponent(ts.transpile(script.code.replace(/import L from "leaflet";/, "const L = window.L;"), { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext }))}`;
      },
    });
    const data = buildBeatMap([
      { ...boundary, count: 3 },
      { ...boundary, code: "22", name: "22", count: 3 },
      { ...boundary, code: "23", name: "23", count: 3 },
    ]);
    const css = await readFile("node_modules/leaflet/dist/leaflet.css", "utf8");
    const styles = `<style>:root{--ipc-color-teal:#006b68;--ipc-color-paper:#fff;--ipc-color-rule:#aaa;--ipc-color-ink:#222} ${css} ${compiled.css.join("\n")}</style>`;
    const period = {
      data,
      agencyName: "Example agency",
      firstMonth: "2024-01",
      lastMonth: "2024-12",
    };
    const slots = { heading: "<h2>Arrests by police beat</h2>" };
    const html = `${styles}${await container.renderToString(component, { props: { ...period, caption: "Agency arrests", source: "Example source" }, slots })}`;
    const personnelHtml = `${styles}${await container.renderToString(component, { props: { ...period, caption: "Arrests where this officer was the arresting officer" }, slots })}`;
    page.on("pageerror", (error) => {
      throw error;
    });
    await page.addScriptTag({ path: "node_modules/leaflet/dist/leaflet.js" });
    await page.setContent(html);
    await expect(page.locator(".leaflet-tooltip")).toHaveText([
      "21 · 3",
      "22 · 3",
      "23 · 3",
    ]);
    await expect(
      page.locator(".leaflet-overlay-pane path.leaflet-interactive"),
    ).toHaveCount(3);
    const panel = page.locator(".arrest-beat-panel");
    await expect(
      panel.getByRole("heading", { level: 2, name: "Arrests by police beat" }),
    ).toBeVisible();
    await expect(panel).toContainText(
      "Example agency · January 2024 to December 2024 · Agency arrests",
    );
    await expect(panel).toContainText(
      "Source: Example source. Boundaries are the supplied map snapshot; historical boundary dates were not provided.",
    );
    await expect(page.locator("[data-arrest-beat-map]")).toBeVisible();
    await expect(page.getByText("Drag or zoom")).toBeVisible();
    await expect(panel).toHaveAttribute(
      "aria-label",
      "Arrests by police beat — Example agency",
    );
    await expect(page.locator("[data-arrest-beat-map]")).toHaveAttribute(
      "aria-label",
      "Police beat boundaries and arrest counts",
    );
    await expect(panel).not.toContainText("Total");
    await expect(panel).not.toContainText("Not mapped");
    await expect(panel).not.toContainText(/patrol beat/i);
    expect(
      await page
        .locator("[aria-label]")
        .evaluateAll((elements) =>
          elements.map((element) => element.getAttribute("aria-label")),
        ),
    ).not.toContainEqual(expect.stringMatching(/patrol beat/i));
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator(".leaflet-tooltip").first()).toBeVisible();
      expect(
        await page
          .locator("[data-arrest-beat-map]")
          .evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
      ).toBe(true);
      await expect
        .poll(() =>
          page.locator(".leaflet-tooltip").evaluateAll((elements) => {
            const boxes = elements.map((element) =>
              element.getBoundingClientRect(),
            );
            return boxes.every((a, index) =>
              boxes
                .slice(index + 1)
                .every(
                  (b) =>
                    a.right <= b.left ||
                    b.right <= a.left ||
                    a.bottom <= b.top ||
                    b.bottom <= a.top,
                ),
            );
          }),
        )
        .toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`beat-map-${width}.png`),
        fullPage: true,
      });
    }
    await page.setContent(personnelHtml);
    const personnelPanel = page.locator(".arrest-beat-panel");
    await expect(personnelPanel).toContainText(
      "Example agency · January 2024 to December 2024 · Arrests where this officer was the arresting officer",
    );
    await expect(personnelPanel).not.toContainText("Source:");
    await expect(personnelPanel).not.toContainText("Agency arrests");
    await expect(page.locator("body")).not.toContainText(
      "No police beat is recorded",
    );
    const context = await browser.newContext({ javaScriptEnabled: false });
    const plain = await context.newPage();
    await plain.setContent(html);
    const plainPanel = plain.locator(".arrest-beat-panel");
    await expect(plain.locator("[data-arrest-beat-map]")).not.toBeVisible();
    await expect(plain.getByText("Drag or zoom")).not.toBeVisible();
    await expect(plainPanel).toContainText("Agency arrests");
    await expect(plainPanel).toContainText("Source: Example source.");
    await expect(
      plain.getByText("Boundaries are the supplied map snapshot"),
    ).toBeVisible();
    await plain.getByText("Arrest counts by beat", { exact: true }).click();
    await expect(plain.locator(".arrest-beat-counts")).toContainText(
      "21: 3 arrests",
    );
    await expect(plain.locator(".arrest-beat-counts li")).toHaveText([
      "21: 3 arrests",
      "22: 3 arrests",
      "23: 3 arrests",
    ]);
    await expect(plainPanel).not.toContainText("Total");
    await expect(plainPanel).not.toContainText("Not mapped");
    await expect(plainPanel).not.toContainText(/patrol beat/i);
    await context.close();
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("pages above the Irving agency and the federal index show no beat map", async ({
  page,
}) => {
  const configuredDatabaseUrl = process.env.DATABASE_URL;
  dotenv.config({ path: ".env", override: true, quiet: true });
  if (configuredDatabaseUrl !== undefined)
    process.env.DATABASE_URL = configuredDatabaseUrl;
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  let rows: { path: string; level: string }[];
  try {
    ({ rows } = await client.query(`with recursive above as (
        select lp.path, lp.level, lp.parent_location_path_id
          from public.agency a
          join public.location_path lp on lp.location_path_id = a.location_path_id
          where a.slug = 'irving-police-department-049f9a'
        union all
        select parent.path, parent.level, parent.parent_location_path_id
          from above
          join public.location_path parent
            on parent.location_path_id = above.parent_location_path_id
      )
      select path, level from above`));
  } finally {
    await client.end();
  }
  expect(rows.map((row) => row.level).sort()).toEqual([
    "administrative_area",
    "place",
    "state",
  ]);
  for (const path of [...rows.map((row) => row.path), "/federal/"]) {
    const response = await page.goto(path);
    expect(response?.ok(), path).toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("[data-arrest-beat-map]")).toHaveCount(0);
  }
});
