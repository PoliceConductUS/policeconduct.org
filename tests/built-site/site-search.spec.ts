import { request } from "@playwright/test";
import { expect, test as base } from "../e2e/page-fixture";
import type { Page } from "../e2e/page-fixture";
import {
  loadSearchFixture,
  type SearchFixture,
  type SearchFixturePage,
} from "../e2e/helpers/search-index";

// These tests run against a site that is already built and served
// (`npm run test:search:built`). The browser loads the real /pagefind/ index
// of that build: no test here answers a /pagefind/ request itself.

const LOOPBACK = "127.0.0.1";
const PRODUCTION_ORIGIN = "https://policeconduct.org";
// The page every masthead test starts on. Any page has the masthead.
const START_PATH = "/about/";
// The masthead lists at most this many results (src/lib/client/site.js).
const MAX_LISTED = 8;
const STATUS_WITH_RESULTS = /^(1 result|[\d,]+ results)$/;

// Nothing leaves this machine: every request to another host is aborted.
const test = base.extend({
  context: async ({ context }, use) => {
    await context.route(
      (url) => url.hostname !== LOOPBACK,
      (route) => route.abort(),
    );
    await use(context);
  },
});

const searchInputLocator = (page: Page) =>
  page.getByRole("combobox", { name: "Search records" });
const searchForm = (page: Page) => page.locator("form[data-site-search]");
const stateControl = (page: Page) =>
  searchForm(page).locator("[data-site-search-state]");
const stateSelect = (page: Page) =>
  searchForm(page).getByLabel("State", { exact: true });
const searchOptions = (page: Page) =>
  page.getByRole("listbox", { name: "Search results" }).getByRole("option");
const optionPaths = (page: Page) =>
  searchOptions(page).locator(".masthead-search-option-path");
// Each option shows its page path. The whole path must match, so a page below
// the target's path is not taken for the target.
const optionFor = (page: Page, target: SearchFixturePage) =>
  searchOptions(page).filter({
    has: page.getByText(target.path, { exact: true }),
  });
const searchStatus = (page: Page) =>
  searchForm(page).locator("[data-site-search-status]");
const statusTotal = async (page: Page) =>
  Number((await searchStatus(page).innerText()).replace(/\D/g, ""));

const openSearch = async (page: Page) => {
  await page.goto(START_PATH);
  return searchInputLocator(page);
};

let fixture: SearchFixture;

// The pages are chosen by database query. A page the database has and the
// built site lacks means the build is older than the data: build again.
test.beforeAll(async () => {
  fixture = await loadSearchFixture();
  const context = await request.newContext({
    baseURL: test.info().project.use.baseURL,
  });
  try {
    const index = await context.get("/pagefind/pagefind-entry.json");
    if (!index.ok()) throw new Error("The served site has no search index.");
    for (const { path } of [
      fixture.texasAgency,
      fixture.outsideAgency,
      fixture.federalAgency,
      fixture.texasCivilCase,
    ]) {
      const response = await context.get(path);
      if (!response.ok()) {
        throw new Error(`${path} is not in the built site. Build again.`);
      }
    }
  } finally {
    await context.dispose();
  }
});

test.describe("masthead search on the built site", () => {
  test("the State control is hidden until the input is used, then lists the indexed states", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await expect(stateControl(page)).toBeHidden();
    await input.focus();
    await expect(stateSelect(page)).toBeVisible();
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

  test("typing an agency name finds its page, announces the total and opens the page", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill(fixture.texasAgency.title);

    const result = optionFor(page, fixture.texasAgency);
    await expect(result).toBeVisible();
    await expect(result).toContainText(fixture.texasAgency.title);

    // The status line gives the total number of matches, not the number shown.
    await expect(searchStatus(page)).toHaveText(STATUS_WITH_RESULTS);
    const listed = await searchOptions(page).count();
    expect(listed).toBeLessThanOrEqual(MAX_LISTED);
    expect(await statusTotal(page)).toBeGreaterThanOrEqual(listed);

    await result.click();
    await expect(page).toHaveURL(
      new URL(fixture.texasAgency.path, page.url()).href,
    );
  });

  test("with All states, agencies in and outside Texas are both found", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill(fixture.texasAgency.title);
    await expect(stateSelect(page)).toHaveValue("");
    await expect(optionFor(page, fixture.texasAgency)).toBeVisible();
    await input.fill(fixture.outsideAgency.title);
    await expect(optionFor(page, fixture.outsideAgency)).toBeVisible();
  });

  test("with Texas chosen, every listed result is a Texas page and the total drops", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill("Police Department");
    await expect(searchStatus(page)).toHaveText(STATUS_WITH_RESULTS);
    const allStates = await statusTotal(page);

    await input.press("Tab");
    await expect(stateSelect(page)).toBeFocused();
    await stateSelect(page).selectOption("Texas");

    await expect.poll(() => statusTotal(page)).toBeLessThan(allStates);
    await expect(searchStatus(page)).toHaveText(STATUS_WITH_RESULTS);
    const texas = await statusTotal(page);
    await expect(searchOptions(page)).toHaveCount(Math.min(texas, MAX_LISTED));

    // The built page itself says which state it belongs to.
    for (const path of await optionPaths(page).allInnerTexts()) {
      const html = await (await page.request.get(path)).text();
      expect(html, path).toContain('data-pagefind-filter="state:Texas"');
    }
  });

  test("with Texas chosen, an agency outside Texas is not found", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill(fixture.outsideAgency.title);
    await expect(optionFor(page, fixture.outsideAgency)).toBeVisible();
    const allStates = await searchStatus(page).innerText();

    await stateSelect(page).selectOption("Texas");
    await expect(searchStatus(page)).not.toHaveText(allStates);
    await expect(optionFor(page, fixture.outsideAgency)).toHaveCount(0);
  });

  test("with Texas chosen, a Texas agency is found", async ({ page }) => {
    const input = await openSearch(page);
    await input.focus();
    await stateSelect(page).selectOption("Texas");
    await input.fill(fixture.texasAgency.title);
    await expect(optionFor(page, fixture.texasAgency)).toBeVisible();
  });

  test("with Texas chosen, a federal agency page is not found", async ({
    page,
  }) => {
    const input = await openSearch(page);
    await input.fill(fixture.federalAgency.title);
    await expect(optionFor(page, fixture.federalAgency)).toBeVisible();
    const allStates = await searchStatus(page).innerText();

    await stateSelect(page).selectOption("Texas");
    await expect(searchStatus(page)).not.toHaveText(allStates);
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

  test("a person's name finds no page under /personnel/", async ({ page }) => {
    const input = await openSearch(page);
    for (const person of fixture.people.slice(0, 5)) {
      await input.fill("");
      await expect(searchStatus(page)).toHaveText("");
      await input.fill(person.title);
      await expect(searchStatus(page)).toHaveText(
        /^(No results|1 result|[\d,]+ results)$/,
      );
      for (const path of await optionPaths(page).allInnerTexts()) {
        expect(path, person.path).not.toMatch(/^\/personnel\//);
      }
      await expect(optionFor(page, person)).toHaveCount(0);
    }
  });

  test("analytics events for a search carry no query text", async ({
    page,
    baseURL,
  }) => {
    // Analytics runs only on the production host, so the served build answers
    // for it. Each request is passed to the local server as it is; the search
    // index is still the built one.
    await page.route(
      (url) => url.origin === PRODUCTION_ORIGIN,
      async (route) => {
        const requested = new URL(route.request().url());
        const response = await page.request.fetch(
          new URL(requested.pathname + requested.search, baseURL).href,
          { method: route.request().method() },
        );
        await route.fulfill({ response });
      },
    );
    const commands: unknown[][] = [];
    await page.exposeFunction("recordAnalyticsCommand", (command: unknown[]) =>
      commands.push(command),
    );
    await page.addInitScript(() => {
      const dataLayer: unknown[] = [];
      dataLayer.push = function (...items: unknown[]) {
        for (const item of items) {
          (
            window as unknown as {
              recordAnalyticsCommand: (command: unknown[]) => void;
            }
          ).recordAnalyticsCommand(Array.from(item as ArrayLike<unknown>));
        }
        return Array.prototype.push.apply(this, items);
      };
      (window as unknown as { dataLayer: unknown[] }).dataLayer = dataLayer;
    });
    const events = (name: string) =>
      commands.filter(
        (command) => command[0] === "event" && command[1] === name,
      );

    await page.goto(`${PRODUCTION_ORIGIN}${START_PATH}`);
    const query = fixture.texasAgency.title;
    await searchInputLocator(page).pressSequentially(query, { delay: 20 });
    await expect(optionFor(page, fixture.texasAgency)).toBeVisible();
    await expect.poll(() => events("search_results").length).toBe(1);
    expect(events("search_results")[0][2]).toMatchObject({
      search_source: "masthead",
      search_state: "all",
      result_count: await statusTotal(page),
    });

    await stateSelect(page).selectOption("Texas");
    await expect.poll(() => events("search_results").length).toBe(2);
    expect(events("search_results")[1][2]).toMatchObject({
      search_source: "masthead",
      search_state: "Texas",
    });

    expect(JSON.stringify(commands).toLowerCase()).not.toContain(
      query.toLowerCase(),
    );
  });
});

test.describe("masthead search on the built site without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the State control is hidden and submitting the plain form lands on /find-records/", async ({
    page,
  }) => {
    await page.goto(START_PATH);
    await expect(stateControl(page)).toBeHidden();
    await expect(stateSelect(page)).toBeHidden();

    const input = searchInputLocator(page);
    await input.fill("Police Department");
    await input.press("Enter");
    await expect(page).toHaveURL(/\/find-records\/\?q=/);
  });
});
