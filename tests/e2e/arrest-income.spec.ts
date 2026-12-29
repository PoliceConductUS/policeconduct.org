import { expect, test } from "@playwright/test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "@astrojs/compiler-rs";
import { experimental_AstroContainer } from "astro/container";
import ts from "typescript";
import { incomeTable } from "../../src/lib/data/arrest-income.js";

// A copy of the helper of personnel-arrest-profiles.spec.ts.
const sourceRoot = new URL("../../src/", import.meta.url);
const transpile = (code: string) =>
  ts.transpile(code, {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
  });
type Scripts = ReturnType<typeof transform>["scripts"];

// Compiles a component, and each component it imports, into directory so
// Node can load them. Other #src imports point at their source files. Each
// component's scripts are kept under its file name, which the compiler puts in
// the script's ID.
const compileComponent = async (
  name: string,
  directory: string,
  css: string[],
  scripts: Map<string, Scripts>,
) => {
  const filename = `${name}.astro`;
  const source = await readFile(
    new URL(`components/${filename}`, sourceRoot),
    "utf8",
  );
  const compiled = transform(source, {
    filename,
    internalURL: import.meta.resolve("astro/compiler-runtime"),
    resultScopedSlot: true,
    resolvePath: (specifier) => specifier,
  });
  css.push(...compiled.css);
  scripts.set(filename, compiled.scripts);
  let code = transpile(
    compiled.code
      .split("\n")
      .filter(
        (line) =>
          !line.startsWith(`import "${filename}?astro&type=style`) &&
          line !== 'import "leaflet/dist/leaflet.css";',
      )
      .join("\n"),
  );
  for (const [, specifier] of code.matchAll(/from "(#src\/[^"]+)"/g)) {
    const child = /^#src\/components\/([^/]+)\.astro$/.exec(specifier)?.[1];
    const target = child
      ? pathToFileURL(await compileComponent(child, directory, css, scripts))
          .href
      : new URL(specifier.slice("#src/".length), sourceRoot).href;
    code = code.replaceAll(`"${specifier}"`, JSON.stringify(target));
  }
  const path = join(directory, `${name}.mjs`);
  await writeFile(path, code);
  return path;
};

const renderComponent = async (
  name: string,
  props: Record<string, unknown>,
) => {
  const directory = await mkdtemp(join(tmpdir(), "personnel-post-fixture-"));
  try {
    const css: string[] = [];
    const scripts = new Map<string, Scripts>();
    const path = await compileComponent(name, directory, css, scripts);
    const { default: component } = await import(pathToFileURL(path).href);
    const container = await experimental_AstroContainer.create({
      resolve: async (id) => {
        const url = new URL(id, "https://fixture.test");
        const script = scripts.get(url.pathname.slice(1))?.[
          Number(url.searchParams.get("index"))
        ];
        if (
          !id.includes("type=script") ||
          script?.type !== "inline" ||
          typeof script.code !== "string"
        ) {
          throw new Error(`Unexpected fixture asset: ${id}`);
        }
        return `data:text/javascript,${encodeURIComponent(transpile(script.code.replace('import L from "leaflet";', "const L = window.L;")))}`;
      },
    });
    return `<style>${css.join("\n")}</style>${await container.renderToString(component, { props })}`;
  } finally {
    await rm(directory, { recursive: true });
  }
};

const note =
  "Income here is the typical (median) household income of the neighborhood where the arrested person lived, based on the home address in the arrest record. It is not the person's own income. It does not show where the arrest happened.";
const noIncomeSentence = (count: string) =>
  `No neighborhood income is recorded for ${count} of this officer's arrests.`;
const incomeRows = [
  { bucket: "band-low", arrestCount: 100, label: "Under $25,000" },
  { bucket: "band-high", arrestCount: 1200, label: "$150,000 or more" },
];
// One assignment's record, with the income rows and the stored count of
// arrests with no neighborhood income given.
const profileWith = (
  rows: object[],
  arrestsWithoutIncomeBand: number,
  totalArrests = 400,
) => ({
  id: "assignment-1",
  assignmentId: "assignment-1",
  agency: { name: "Example agency", href: null },
  coverage: {
    source: "example/arrests",
    firstMonth: "2020-01",
    lastMonth: "2020-02",
    totalArrests,
    chargeRows: 5,
    distinctChargeRecords: 4,
    arrestsWithoutBeat: 0,
    arrestsWithoutIncomeBand,
  },
  breakdowns: {
    by_year: { "2020": 4 },
    by_month: { "2020-02": 1, "2020-01": 3 },
    by_iso_week: { "2020-W01": 4 },
    by_day_of_week: { Mon: 4 },
  },
  incomeRows: rows,
});
const render = (profile: object) =>
  renderComponent("PersonnelArrestProfiles", { profiles: [profile] });

test("incomeTable returns stored rows in the order given and names a malformed row", () => {
  expect(incomeTable("assignment-1", incomeRows)).toEqual(incomeRows);
  expect(incomeTable("assignment-1", [...incomeRows].reverse())).toEqual(
    [...incomeRows].reverse(),
  );
  expect(incomeTable("assignment-1", [])).toEqual([]);
  for (const malformed of [
    { bucket: "band-high", arrestCount: 3, label: null },
    { bucket: "band-high", arrestCount: 3 },
    { bucket: "band-high", arrestCount: "3", label: "$150,000 or more" },
    { bucket: "band-high", label: "$150,000 or more" },
    null,
  ])
    expect(() =>
      incomeTable("assignment-7", [incomeRows[0], malformed]),
    ).toThrow("Invalid income row 1 for arrest scope assignment-7");
});

test("income table shows the stored labels and counts with the percentage of all arrests", async ({
  page,
}) => {
  await page.setContent(await render(profileWith(incomeRows, 0)));
  const article = page.locator("#arrest-records article");
  const table = article.getByRole("table", {
    name: "Estimated household income",
    exact: true,
  });
  await expect(table).toHaveCount(1);
  await expect(table.locator("caption")).toHaveText(
    "Estimated household income",
  );
  await expect(table).not.toHaveAttribute("data-breakdown");
  await expect(table.locator('thead th[scope="col"]')).toHaveText([
    "Estimated household income",
    "Count",
    "Percentage",
  ]);
  // Stored rows only: no Total, Unknown, No recorded date or other row.
  expect(
    await table
      .locator("tbody tr")
      .evaluateAll((rows) =>
        rows.map((row) => [...row.children].map((cell) => cell.textContent)),
      ),
  ).toEqual([
    ["Under $25,000", "100", "25.0%"],
    ["$150,000 or more", "1,200", "300.0%"],
  ]);
  await expect(table.locator('tbody th[scope="row"]')).toHaveCount(2);
  await expect(table.locator("tfoot")).toHaveCount(0);
  const details = article.locator("details").filter({
    has: page.getByRole("table", {
      name: "Estimated household income",
      exact: true,
    }),
  });
  await expect(details).toHaveCount(1);
  await expect(details).toHaveAttribute("open");
  await expect(details.locator("summary")).toHaveText(
    "Estimated household income (2 groups)",
  );
  // The note is inside the table's <details>, after the table.
  expect(
    await details.evaluate((element) =>
      [...element.children].map((child) => child.tagName),
    ),
  ).toEqual(["SUMMARY", "DIV", "P"]);
  expect((await details.locator("> p").textContent())!.startsWith(note)).toBe(
    true,
  );
  // The income table is the last table, after the last count table.
  expect(
    await article.evaluate((element) => {
      const tables = [...element.querySelectorAll("table")];
      return tables.map((item) => item.hasAttribute("data-breakdown"));
    }),
  ).toEqual([true, true, true, true, false]);
  await expect(article).not.toContainText("No neighborhood income");
});

test("income rows that do not add up to the arrest total render as stored", async ({
  page,
}) => {
  await page.setContent(
    await render(
      profileWith(
        [
          { bucket: "band-low", arrestCount: 300, label: "Under $25,000" },
          { bucket: "band-high", arrestCount: 200, label: "$150,000 or more" },
        ],
        0,
      ),
    ),
  );
  await expect(
    page
      .getByRole("table", { name: "Estimated household income", exact: true })
      .locator("tbody td"),
  ).toHaveText(["300", "75.0%", "200", "50.0%"]);
});

test("arrests with no neighborhood income are counted in a sentence under the table, or alone", async ({
  page,
}) => {
  await page.setContent(await render(profileWith(incomeRows, 12)));
  const article = page.locator("#arrest-records article");
  // The sentence is the next element after the table's <details>, and last.
  expect(
    await article.evaluate((element) => ({
      last: element.lastElementChild!.textContent,
      previous:
        element.lastElementChild!.previousElementSibling!.querySelector(
          "caption",
        )!.textContent,
    })),
  ).toEqual({
    last: noIncomeSentence("12"),
    previous: "Estimated household income",
  });

  await page.setContent(await render(profileWith(incomeRows, 1200)));
  await expect(article).toContainText(noIncomeSentence("1,200"));

  // No income rows: no income table, and the sentence alone after the tables.
  await page.setContent(await render(profileWith([], 6, 6)));
  await expect(
    article.getByRole("table", {
      name: "Estimated household income",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(article).not.toContainText("Estimated household income");
  await expect(article).not.toContainText("Income here is");
  expect(
    await article.evaluate((element) => ({
      last: element.lastElementChild!.textContent,
      previous: element
        .lastElementChild!.previousElementSibling!.querySelector("table")!
        .getAttribute("data-breakdown"),
    })),
  ).toEqual({ last: noIncomeSentence("6"), previous: "by_day_of_week" });

  await page.setContent(await render(profileWith([], 0)));
  await expect(article).toBeVisible();
  await expect(article).not.toContainText("No neighborhood income");
});
