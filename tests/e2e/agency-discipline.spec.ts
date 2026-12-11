import { expect, test } from "./page-fixture";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "@astrojs/compiler-rs";
import { experimental_AstroContainer } from "astro/container";
import ts from "typescript";

const renderComponent = async (
  name: string,
  props: Record<string, unknown>,
) => {
  const source = await readFile(
    new URL(`../../src/components/${name}.astro`, import.meta.url),
    "utf8",
  );
  const compiled = transform(
    source.replace(/^import "#src\/styles\/civic-ledger.css";$/m, ""),
    {
      internalURL: import.meta.resolve("astro/compiler-runtime"),
      resultScopedSlot: true,
      resolvePath: (specifier) => specifier,
    },
  );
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

// Staff counts of distinct people come from the intake view site_agency_count
// through loadAgencyDetail; the roster shows them as given.
const counts = {
  personnel: 3,
  currentPersonnel: 1,
  formerPersonnel: 1,
  uncertainPersonnel: 1,
};

test("roster summary shows the staff counts it is given", async ({ page }) => {
  await page.setContent(
    await renderComponent("AgencyPersonnelList", {
      counts: {
        personnel: 4,
        currentPersonnel: 2,
        formerPersonnel: 1,
        uncertainPersonnel: 1,
      },
      employees: [
        {
          assignments: [{}],
          officer: {
            first_name: "Jane",
            last_name: "Doe",
            path: "/personnel/jane-doe/",
          },
          disciplineCount: 0,
          personnelDisciplineCount: 0,
        },
      ],
    }),
  );
  await expect(page.locator("[data-roster-summary]")).toHaveText(
    "4 personnel · 2 current · 1 former · 1 uncertain",
  );
  await page.setContent(
    await renderComponent("AgencyPersonnelList", {
      counts: {
        personnel: 3,
        currentPersonnel: 2,
        formerPersonnel: 1,
        uncertainPersonnel: 0,
      },
      employees: [],
    }),
  );
  await expect(page.locator("[data-roster-summary]")).toHaveText(
    "3 personnel · 2 current · 1 former",
  );
});

test("roster links agency-specific discipline counts and omits zero counts", async ({
  page,
}) => {
  await page.setContent(
    await renderComponent("AgencyPersonnelList", {
      counts,
      employees: [
        {
          assignments: [{}],
          officer: {
            first_name: "Jane",
            last_name: "Doe",
            path: "/personnel/jane-doe/",
          },
          disciplineCount: 2,
          personnelDisciplineCount: 3,
        },
        {
          assignments: [{}],
          officer: {
            first_name: "John",
            last_name: "Doe",
            path: "/personnel/john-doe/",
          },
          disciplineCount: 1,
          personnelDisciplineCount: 2,
        },
        {
          assignments: [{}],
          officer: {
            first_name: "Sam",
            last_name: "Doe",
            path: "/personnel/sam-doe/",
          },
          disciplineCount: 0,
          personnelDisciplineCount: 1,
        },
      ],
    }),
  );
  await expect(
    page.getByRole("link", { name: "2 discipline records", exact: true }),
  ).toHaveAttribute("href", "/personnel/jane-doe/#discipline");
  await expect(
    page.getByRole("link", { name: "1 discipline record", exact: true }),
  ).toHaveAttribute("href", "/personnel/john-doe/#discipline");
  await expect(
    page
      .locator("[data-roster-item]")
      .filter({ hasText: "Doe, Sam" })
      .locator('a[href$="#discipline"]'),
  ).toHaveCount(0);
});

test("discipline filter includes personnel without agency-linked records and restores all personnel", async ({
  page,
}) => {
  await page.setContent(
    await renderComponent("AgencyPersonnelList", {
      counts,
      employees: [
        {
          assignments: [{}],
          officer: {
            first_name: "Jane",
            last_name: "Doe",
            path: "/personnel/jane-doe/",
          },
          disciplineCount: 2,
          personnelDisciplineCount: 3,
        },
        {
          assignments: [{}],
          officer: {
            first_name: "Alex",
            last_name: "Roe",
            path: "/personnel/alex-roe/",
          },
          disciplineCount: 0,
          personnelDisciplineCount: 1,
        },
        {
          assignments: [{}],
          officer: {
            first_name: "Sam",
            last_name: "Smith",
            path: "/personnel/sam-smith/",
          },
          disciplineCount: 0,
          personnelDisciplineCount: 0,
        },
      ],
    }),
  );
  const filter = page.getByRole("checkbox", {
    name: "With discipline actions",
  });
  await filter.check();
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(2);
  await expect(
    page.getByRole("link", { name: "Roe, Alex", exact: true }),
  ).toBeVisible();
  await expect(page.locator("[data-roster-summary]")).toHaveText(
    "Showing 2 of 3",
  );
  await filter.uncheck();
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(3);
});

test("discipline filter combines with the name filter", async ({ page }) => {
  await page.setContent(
    await renderComponent("AgencyPersonnelList", {
      counts,
      employees: Array.from({ length: 16 }, (_, index) => ({
        assignments: [index === 1 ? { end_date: "2025-01-01" } : {}],
        officer: {
          first_name: `Person ${index}`,
          last_name: "Officer",
          path: `/personnel/person-${index}/`,
        },
        disciplineCount: index === 0 ? 1 : 0,
        personnelDisciplineCount: index < 2 ? 1 : 0,
      })),
    }),
  );
  await expect(page.locator("[data-facet]")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "With discipline actions" }).check();
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(2);
  await page.getByRole("searchbox").fill("Person 1");
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(1);
  await page.getByRole("searchbox").fill("Person 2");
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(0);
  await expect(page.locator("[data-roster-empty]")).toBeVisible();
});
