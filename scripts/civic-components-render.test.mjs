import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { transform } from "@astrojs/compiler-rs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";

const cache = new URL("../.cache/", import.meta.url);

const compile = async (name, resolvedImports, directory) => {
  const source = new URL(`../src/components/${name}.astro`, import.meta.url);
  const compiled = transform(await readFile(source, "utf8"), {
    filename: source.pathname,
    internalURL: "astro/compiler-runtime",
    inlineComponentAssets: true,
    resultScopedSlot: true,
    resolvePath: (specifier) => specifier,
  });
  const modulePath = join(directory, `${name}.mts`);
  let code = compiled.code;
  for (const [from, to] of resolvedImports) code = code.replaceAll(from, to);
  await writeFile(modulePath, code);
  return import(modulePath);
};

const render = async (name, props, dependencies = []) => {
  await mkdir(cache, { recursive: true });
  const directory = await mkdtemp(join(cache.pathname, "civic-render-"));
  try {
    const resolved = new Map([
      [
        "#src/lib/format.js",
        new URL("../src/lib/format.js", import.meta.url).pathname,
      ],
    ]);
    for (const dependency of dependencies) {
      await compile(dependency, resolved, directory);
      resolved.set(
        `#src/components/${dependency}.astro`,
        `./${dependency}.mts`,
      );
    }
    const { default: Component } = await compile(name, resolved, directory);
    const container = await AstroContainer.create();
    return await container.renderToString(Component, { props });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

test("CivicScopedRowsTable renders a date-only filed date on the same calendar day in any time zone", async () => {
  const html = await render(
    "CivicScopedRowsTable",
    {
      records: {
        kind: "civil-cases",
        emptyLabel: "none",
        totalCount: 1,
        rows: [
          {
            id: "case-1",
            title: "Case One",
            court: "Example District Court",
            filedDate: "2022-06-21",
            href: null,
            agencies: [],
            personnel: [],
            searchText: "",
          },
        ],
      },
    },
    ["TableScroll"],
  );
  assert.match(html, /Jun 21, 2022/);
});

const drillProps = (browse) => ({
  drill: true,
  childCount: "2",
  childLabel: "Counties",
  jumpOptions: [{ href: "/tx/a/", label: "A" }],
  placeholder: "Choose county…",
  selectLabel: "County",
  browse,
});

test("StatCell drill cell without a browse link still renders the jump select over its options", async () => {
  const html = await render("StatCell", drillProps(null));
  assert.match(html, /<form[^>]*data-jump-form/);
  assert.doesNotMatch(html, /<form[^>]*action=/);
  assert.match(html, /<option value="\/tx\/a\/">A<\/option>/);
  assert.doesNotMatch(html, /jump-browse/);
  assert.match(html, /Start here/);
});

test("StatCell drill cell with no options and no browse link renders no jump form", async () => {
  const html = await render("StatCell", {
    ...drillProps(null),
    jumpOptions: [],
  });
  assert.doesNotMatch(html, /<form/);
  assert.match(html, /Start here/);
});

test("StatCell drill cell with a browse link renders the jump form with its action", async () => {
  const html = await render(
    "StatCell",
    drillProps({ href: "/tx/counties/", label: "Browse all 2 counties →" }),
  );
  assert.match(html, /<form[^>]*action="\/tx\/counties\/"/);
  assert.match(html, /jump-browse/);
});

const licenseCard = (authority) => ({
  id: "lic-1",
  licenseType: "Peace Officer Certification",
  status: "Active",
  firstAwarded: null,
  authority,
});

test("PersonnelLicenseCards shows an authority whose page is not published as plain text", async () => {
  const html = await render("PersonnelLicenseCards", {
    licenses: [
      licenseCard({
        id: "la-1",
        name: "Example Standards Board",
        abbreviation: "ESB",
        website: null,
        href: null,
      }),
    ],
  });
  assert.match(html, /id="license-lic-1"/);
  // The component styles its own cards, so each element carries its scope class.
  assert.match(html, /<dd[^>]*>\s*ESB\s*<\/dd>/);
  assert.doesNotMatch(html, /<a /);
});

test("PersonnelLicenseCards links an authority whose page is published", async () => {
  const html = await render("PersonnelLicenseCards", {
    licenses: [
      licenseCard({
        id: "la-1",
        name: "Example Standards Board",
        abbreviation: null,
        website: null,
        href: "/tx/licensing-authorities/esb/",
      }),
    ],
  });
  assert.match(
    html,
    /<a href="\/tx\/licensing-authorities\/esb\/"[^>]*>\s*Example Standards Board\s*<\/a>/,
  );
});
