import { expect, test } from "./page-fixture";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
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
  // The compiled module imports #src paths, which resolve only inside the
  // repository, so it is written under the git-ignored .cache folder.
  const cache = fileURLToPath(new URL("../../.cache/", import.meta.url));
  await mkdir(cache, { recursive: true });
  const directory = await mkdtemp(join(cache, "agency-roster-fixture-"));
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
          adverseActionCount: 0,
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

test("adverse-action filter shows only personnel with adverse actions and restores all personnel", async ({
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
          adverseActionCount: 3,
        },
        {
          assignments: [{}],
          officer: {
            first_name: "Alex",
            last_name: "Roe",
            path: "/personnel/alex-roe/",
          },
          adverseActionCount: 1,
        },
        {
          assignments: [{}],
          officer: {
            first_name: "Sam",
            last_name: "Smith",
            path: "/personnel/sam-smith/",
          },
          adverseActionCount: 0,
        },
      ],
    }),
  );
  const filter = page.getByRole("checkbox", {
    name: "With adverse actions",
  });
  await filter.check();
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(2);
  await expect(
    page.getByRole("link", { name: "Roe, Alex", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Smith, Sam", exact: true }),
  ).toBeHidden();
  await expect(page.locator("[data-roster-summary]")).toHaveText(
    "Showing 2 of 3",
  );
  await filter.uncheck();
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(3);
});

test("adverse-action filter combines with the name filter", async ({
  page,
}) => {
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
        adverseActionCount: index < 2 ? 1 : 0,
      })),
    }),
  );
  await expect(page.locator("[data-facet]")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "With adverse actions" }).check();
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(2);
  await page.getByRole("searchbox").fill("Person 1");
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(1);
  await page.getByRole("searchbox").fill("Person 2");
  await expect(page.locator("[data-roster-item]:visible")).toHaveCount(0);
  await expect(page.locator("[data-roster-empty]")).toBeVisible();
});
