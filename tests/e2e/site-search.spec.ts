import { expect, test } from "./page-fixture";
import type { Page } from "./page-fixture";
import { request } from "@playwright/test";
import {
  buildSearchIndex,
  loadSearchFixture,
  searchAssetContentType,
  type SearchFixture,
  type SearchFixturePage,
  type SearchIndexFile,
} from "./helpers/search-index";

// The page every masthead test starts on. Any page has the masthead.
const START_PATH = "/about/";

// The masthead search input carries an explicit role="combobox" in markup
// (src/components/MastheadSearch.astro) regardless of whether JavaScript
// runs, so both the JS-enhanced and no-JS specs below look it up the same
// way via its accessible name (the visually-hidden <label for="site-search">).
const searchInputLocator = (page: Page) =>
  page.getByRole("combobox", { name: "Search records" });
const searchForm = (page: Page) => page.locator("form[data-site-search]");
const stateControl = (page: Page) =>
  searchForm(page).locator("[data-site-search-state]");
const stateSelect = (page: Page) =>
  searchForm(page).getByLabel("State", { exact: true });
const searchOptions = (page: Page) =>
  page.getByRole("listbox", { name: "Search results" }).getByRole("option");
// Each option shows its page path, so a page is named by its path.
const optionFor = (page: Page, target: SearchFixturePage) =>
  searchOptions(page).filter({ hasText: target.path });
const searchStatus = (page: Page) =>
  searchForm(page).locator("[data-site-search-status]");

test.describe("masthead search (Pagefind-enhanced)", () => {
  let fixture: SearchFixture;
  let person: SearchFixturePage;
  let files: SearchIndexFile[];

  // Index the pages as the site renders them, with the production search
  // engine, and serve that index at /pagefind/. This exercises search without
  // building every page on the site.
  test.beforeAll(async () => {
    fixture = await loadSearchFixture();
    const context = await request.newContext({
      baseURL: test.info().project.use.baseURL,
    });
    const render = async ({ path }: SearchFixturePage) => {
      const response = await context.get(path);
      if (!response.ok()) throw new Error(`${path} did not render.`);
      return { content: await response.text(), url: path };
    };
    try {
      const indexed = await Promise.all(
        [
          fixture.texasAgency,
          fixture.outsideAgency,
          fixture.federalAgency,
          fixture.texasCivilCase,
        ].map(render),
      );
      // A person whose name is only on pages about that person: no other
      // indexed page holds every word of the name.
      const otherPages = indexed.map(({ content }) => content.toLowerCase());
      const onlyOnOwnPages = fixture.people.find(({ title }) => {
        const words = title.toLowerCase().split(/\s+/).filter(Boolean);
        return !otherPages.some((html) =>
          words.every((word) => html.includes(word)),
        );
      });
      if (!onlyOnOwnPages) {
        throw new Error("No person whose name is only on their own pages.");
      }
      person = onlyOnOwnPages;
      files = await buildSearchIndex([...indexed, await render(person)]);
    } finally {
      await context.dispose();
    }
  });

  const openSearch = async (page: Page) => {
    await page.route("**/pagefind/**", async (route) => {
      const asset = new URL(route.request().url()).pathname.slice(
        "/pagefind/".length,
      );
      const file = files.find((entry) => entry.path === asset);
      if (!file) throw new Error(`Missing generated Pagefind asset: ${asset}`);
      await route.fulfill({
        body: Buffer.from(file.content),
        contentType: searchAssetContentType(asset),
      });
    });
    await page.goto(START_PATH);
    return searchInputLocator(page);
  };

  test("typing an agency name surfaces a result that navigates to its page", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill(fixture.texasAgency.title);

    const result = optionFor(page, fixture.texasAgency);
    await expect(result).toBeVisible();
    await expect(result).toContainText(fixture.texasAgency.title);

    // aria-live result count announcement (site-search spec requirement).
    await expect(searchStatus(page)).toContainText(/result/i);

    await result.click();
    await expect(page).toHaveURL(
      new URL(fixture.texasAgency.path, page.url()).href,
    );
  });

  test("the State control lists the states of the indexed pages", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await expect(stateControl(page)).toBeHidden();
    await input.focus();
    await expect(stateSelect(page)).toBeVisible();
    await expect(
      searchForm(page).getByText("State", { exact: true }),
    ).toBeVisible();
    const options = await stateSelect(page).locator("option").allInnerTexts();
    expect(options[0]).toBe("All states");
    expect(options).toContain("Texas");
    const states = options.slice(1);
    expect(states.length).toBeGreaterThan(1);
    expect(states).toEqual(
      [...states].sort(
        new Intl.Collator("en", { sensitivity: "base" }).compare,
      ),
    );
  });

  test("with All states, agencies in and outside Texas are both found", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill("Police Department");
    await expect(stateSelect(page)).toHaveValue("");
    await expect(optionFor(page, fixture.texasAgency)).toBeVisible();
    await expect(optionFor(page, fixture.outsideAgency)).toBeVisible();
  });

  test("with Texas chosen, an agency outside Texas is not found", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill("Police Department");
    await expect(optionFor(page, fixture.outsideAgency)).toBeVisible();
    await stateSelect(page).selectOption("Texas");
    await expect(optionFor(page, fixture.outsideAgency)).toHaveCount(0);
    await expect(optionFor(page, fixture.texasAgency)).toBeVisible();
  });

  test("with Texas chosen, a federal agency page is not found", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill(fixture.federalAgency.title);
    await expect(optionFor(page, fixture.federalAgency)).toBeVisible();
    await stateSelect(page).selectOption("Texas");
    await expect(optionFor(page, fixture.federalAgency)).toHaveCount(0);
  });

  test("with Texas chosen, a civil case linked to a Texas agency is found", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.focus();
    await stateSelect(page).selectOption("Texas");
    await input.fill(fixture.texasCivilCase.title);
    await expect(optionFor(page, fixture.texasCivilCase)).toBeVisible();
  });

  test("a person's name returns no results", async ({ page }) => {
    const input = await openSearch(page);
    await input.fill(person.title);
    await expect(searchForm(page).getByText("No results.")).toBeVisible();
    await expect(searchStatus(page)).toHaveText("No results");
    await expect(searchOptions(page)).toHaveCount(0);
  });

  test("with Texas chosen, a query that matches only outside Texas shows no results", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill(fixture.outsideAgency.title);
    await expect(optionFor(page, fixture.outsideAgency)).toBeVisible();
    await stateSelect(page).selectOption("Texas");
    await expect(searchForm(page).getByText("No results.")).toBeVisible();
    await expect(searchStatus(page)).toHaveText("No results");
    await expect(searchOptions(page)).toHaveCount(0);
  });

  test("Tab moves from the input to the State control, and a new state updates the status", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill("Police Department");
    await expect(optionFor(page, fixture.outsideAgency)).toBeVisible();
    const allStates = await searchStatus(page).innerText();
    expect(allStates).toMatch(/^\d+ results$/);

    await input.press("Tab");
    await expect(stateSelect(page)).toBeFocused();
    await stateSelect(page).selectOption("Texas");

    await expect(searchStatus(page)).not.toHaveText(allStates);
    await expect(searchStatus(page)).toHaveText(/^(1 result|\d+ results)$/);
    expect(Number.parseInt(await searchStatus(page).innerText(), 10)).toBe(
      await searchOptions(page).count(),
    );
  });

  for (const viewport of [
    { name: "desktop", width: 1280, height: 800 },
    { name: "mobile", width: 390, height: 800 },
  ]) {
    test(`at ${viewport.name} width the results open below the input and the State control`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const input = await openSearch(page);
      await input.fill("Police Department");
      await expect(optionFor(page, fixture.texasAgency)).toBeVisible();
      const box = async (locator: ReturnType<typeof stateSelect>) => {
        const bounds = await locator.boundingBox();
        if (!bounds) throw new Error("The element is not laid out.");
        return bounds;
      };
      const inputBox = await box(input);
      const selectBox = await box(stateSelect(page));
      const panelBox = await box(page.locator("[data-site-search-panel]"));
      if (viewport.name === "desktop") {
        // One row: the State control sits after the input.
        expect(selectBox.x).toBeGreaterThanOrEqual(inputBox.x + inputBox.width);
        expect(selectBox.y).toBeLessThan(inputBox.y + inputBox.height);
      } else {
        // One column: the State control sits below the input.
        expect(selectBox.y).toBeGreaterThanOrEqual(
          inputBox.y + inputBox.height,
        );
      }
      expect(panelBox.y).toBeGreaterThanOrEqual(
        Math.max(inputBox.y + inputBox.height, selectBox.y + selectBox.height),
      );
    });
  }
});

test.describe("masthead search without a search index", () => {
  test("when the search index fails to load, the State control stays hidden and submit still works", async ({
    page,
  }) => {
    let loadAttempts = 0;
    await page.route("**/pagefind/**", (route) => {
      loadAttempts += 1;
      return route.abort();
    });
    await page.goto(START_PATH);
    const input = searchInputLocator(page);
    await input.fill("Police Department");
    await expect.poll(() => loadAttempts).toBe(1);
    // Longer than the search debounce, so a search would have run by now.
    await page.waitForTimeout(500);
    await expect(stateControl(page)).toBeHidden();
    await expect(searchOptions(page)).toHaveCount(0);

    await input.press("Enter");
    await expect(page).toHaveURL(/\/find-records\/\?q=/);
  });

  test("an index with no filter list keeps the State control hidden and still searches", async ({
    page,
  }) => {
    await page.route("**/pagefind/**", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: 'export const search = async () => ({ results: [{ data: async () => ({ url: "/about/", meta: { title: "Fixture result" } }) }] });',
      }),
    );
    await page.goto(START_PATH);
    await searchInputLocator(page).fill("fixture");
    await expect(searchOptions(page)).toHaveCount(1);
    await expect(stateControl(page)).toBeHidden();
  });
});

test.describe("masthead search no-JS fallback", () => {
  test.use({ javaScriptEnabled: false });

  test("the State control is hidden and submitting the plain form lands on /find-records/", async ({
    page,
  }) => {
    await page.goto(START_PATH);

    await expect(stateControl(page)).toBeHidden();
    await expect(stateSelect(page)).toBeHidden();
    await expect(
      searchForm(page).getByText("State", { exact: true }),
    ).toBeHidden();

    const searchInput = searchInputLocator(page);
    await searchInput.fill("Police Department");
    await searchInput.press("Enter");

    await expect(page).toHaveURL(/\/find-records\/\?q=/);
  });
});

test.describe("Find Records", () => {
  test("a capped group can be shown in full", async ({ page }) => {
    await page.goto("/find-records/");
    await page.getByLabel("Place or agency").fill("dallas");

    const agencies = page.locator('[data-result-list="agency"] a');
    await expect(agencies).toHaveCount(12);

    const showAll = page.getByRole("button", {
      name: /^Show all \d+ agencies$/,
    });
    const total = Number((await showAll.innerText()).match(/\d+/)?.[0]);
    expect(total).toBeGreaterThan(12);
    await showAll.click();

    await expect(agencies).toHaveCount(total);
    await expect(showAll).toBeHidden();
    await expect(agencies.nth(12)).toBeFocused();
  });
});
