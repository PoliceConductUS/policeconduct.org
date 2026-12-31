import { test, expect } from "@playwright/test";
import { createIndex, close } from "pagefind";
import { forwardHost } from "./helpers/forward-host.mjs";

const RELEASE_ORIGIN = "https://abc1234.release.policeconduct.org";

// A forwarded request still in flight must finish before the test ends, or
// Playwright charges its "Test ended" error to the next test in the worker.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "wait" });
});

// Serve this checkout behind production URLs. Every external request is
// intercepted: these tests cannot reach Google or submit an actual form.
async function visitSite(page, baseURL, url, options = {}) {
  const commands = [];
  const commandTypes = [];
  const tagLoads = [];
  const submissions = [];
  await page.exposeFunction("recordAnalyticsCommand", (entryType, command) => {
    commandTypes.push(entryType);
    commands.push(command);
  });
  await page.addInitScript(() => {
    window.dataLayer = [];
    window.dataLayer.push = function (...items) {
      for (const item of items) {
        const entryType = Object.prototype.toString.call(item);
        window.recordAnalyticsCommand(entryType, Array.from(item));
      }
      return Array.prototype.push.apply(this, items);
    };
    window.grecaptcha = {
      enterprise: {
        ready(callback) {
          callback();
        },
        async execute() {
          return "intercepted-recaptcha-token";
        },
      },
    };
  });
  const forwarded = [
    "https://policeconduct.org",
    "https://www.policeconduct.org",
    "https://preview.example.org",
    RELEASE_ORIGIN,
    baseURL,
  ].map((origin) => new URL(origin).hostname);
  for (const hostname of forwarded) {
    await forwardHost(page, baseURL, `https://${hostname}`);
  }
  // Registered last, so it runs first and falls back to forwardHost.
  await page.route("**/*", async (route) => {
    const request = route.request();
    const requested = new URL(request.url());
    if (requested.pathname === "/find-records/data.json") {
      await route.fulfill({ json: [] });
      return;
    }
    if (requested.hostname === "www.googletagmanager.com") {
      tagLoads.push({
        id: requested.searchParams.get("id"),
        ...(await page.evaluate(() => ({
          async: [...document.scripts].find(
            (script) =>
              script.src !== "" &&
              new URL(script.src).hostname === "www.googletagmanager.com",
          )?.async,
          queue: Array.from(window.dataLayer || [], (entry) =>
            Array.from(entry),
          ),
        }))),
      });
      await route.fulfill({ contentType: "text/javascript", body: "" });
      return;
    }
    if (requested.pathname === "/api/forms/submit") {
      submissions.push(request.postDataJSON());
      await route.fulfill({
        status: options.responseStatus || 200,
        json: options.formResponse || { verificationPending: true },
      });
      return;
    }
    if (forwarded.includes(requested.hostname)) {
      await route.fallback();
      return;
    }
    await route.abort();
  });
  await page.goto(url, options.referer ? { referer: options.referer } : {});
  await expect
    .poll(() => page.evaluate(() => typeof window.__IPC_ANALYTICS__?.track))
    .toBe("function");
  if (!options.keepConsentOpen) {
    await page
      .getByRole("button", { name: "Decline all", exact: true })
      .click();
  }
  return {
    commands,
    commandTypes,
    tagLoads,
    submissions,
    events: (name) =>
      commands.filter(
        (command) => command[0] === "event" && command[1] === name,
      ),
  };
}

test("production initializes the queue before one asynchronous Google load", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/find-records/?token=private-token&q=private-search&utm_source=newsletter#private-fragment",
    { referer: "https://policeconduct.org/verify/?token=private-referrer" },
  );
  await expect.poll(() => analytics.tagLoads.length).toBe(1);
  expect([...new Set(analytics.commandTypes)]).toEqual(["[object Arguments]"]);
  expect(analytics.tagLoads[0].async).toBe(true);
  expect(
    analytics.tagLoads[0].queue.some((entry) => entry[0] === "config"),
  ).toBe(true);
  const config = analytics.commands.find((command) => command[0] === "config");
  // The measurement ID is build configuration; the tag and the config command
  // must carry the same one.
  expect(config[1]).toMatch(/^G-[A-Z0-9]+$/);
  expect(analytics.tagLoads[0].id).toBe(config[1]);
  expect(config[2]).toMatchObject({
    send_page_view: false,
    page_location:
      "https://policeconduct.org/find-records/?utm_source=newsletter",
    page_path: "/find-records/",
    page_referrer: "https://policeconduct.org/verify/",
  });
  expect(analytics.events("page_view")).toHaveLength(1);
  expect(JSON.stringify(analytics.commands)).not.toContain("private-");
});

for (const origin of [
  "http://policeconduct.org",
  "http://www.policeconduct.org",
  "https://preview.example.org",
  "https://policeconduct.org:444",
  RELEASE_ORIGIN,
  "local",
]) {
  test(`does not collect or load Google on ${origin}`, async ({
    page,
    baseURL,
  }) => {
    const analytics = await visitSite(
      page,
      baseURL,
      `${origin === "local" ? baseURL : origin}/about/contact/`,
    );
    await page.evaluate(() => {
      window.gtag = (...args) => window.dataLayer.push(args);
      window.__IPC_ANALYTICS__.track("form_submit_attempt", {
        form_name: "contact",
      });
    });
    expect(analytics.tagLoads).toEqual([]);
    expect(analytics.commands).toEqual([]);
  });
}

test("all custom URL fields remove private queries and fragments", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://www.policeconduct.org/about/contact/",
  );
  await page.evaluate(() => {
    window.__IPC_ANALYTICS__.track("outbound_link_click", {
      destination_url:
        "https://example.org/public/?query=private-search&token=private-token&utm_medium=email#private-fragment",
      href_path: "/find-records/?q=private-search#private-fragment",
      page_location:
        "https://www.policeconduct.org/verify/?note=private-note&token=private-token#private-fragment",
      page_path: "/verify/?token=private-token#private-fragment",
      page_referrer:
        "https://example.org/?token=private-referrer#private-fragment",
      prefill_key: "/report/new/?token=private-token#private-fragment",
    });
  });
  await expect
    .poll(() => analytics.events("outbound_link_click").length)
    .toBe(1);
  expect(analytics.events("outbound_link_click")[0][2]).toMatchObject({
    destination_url: "https://example.org/public/?utm_medium=email",
    href_path: "/find-records/",
    page_location: "https://www.policeconduct.org/verify/",
    page_path: "/verify/",
    page_referrer: "https://example.org/",
    prefill_key: "/report/new/",
  });
  expect(JSON.stringify(analytics.commands)).not.toContain("private-");
});

test("current masthead links each emit their single navigation or CTA event", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/about/contact/",
  );
  await page.evaluate(() =>
    document.addEventListener("click", (event) => event.preventDefault()),
  );
  for (const [label, eventName, path] of [
    ["News", "nav_link_click", "/news/"],
    ["Donate", "nav_link_click", "/donate/"],
    ["Share an experience", "nav_cta_click", "/report/new/"],
    ["Volunteer", "nav_cta_click", "/volunteer/"],
  ]) {
    const before = analytics.commands.length;
    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("link", {
        name: label,
        exact: true,
      })
      .click();
    await expect.poll(() => analytics.commands.length).toBe(before + 1);
    expect(analytics.commands.at(-1)).toMatchObject([
      "event",
      eventName,
      { href_path: path, link_text: label },
    ]);
  }
  const before = analytics.commands.length;
  await page.locator(".masthead-mark").click();
  await expect.poll(() => analytics.commands.length).toBe(before + 1);
  expect(analytics.commands.at(-1)).toMatchObject([
    "event",
    "nav_link_click",
    { href_path: "/" },
  ]);
});

test("finder reports settled outcomes and bounded selections without query text", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/find-records/",
  );
  // The specific data route takes precedence over the catch-all proxy.
  await page.route("**/find-records/data.json", (route) =>
    route.fulfill({
      json: [
        {
          type: "agency",
          results: [
            {
              searchText: "private-search",
              label: "private-result-label",
              href: "/tx/example-agency/?q=private-search#private-fragment",
            },
          ],
        },
      ],
    }),
  );
  const input = page.locator("[data-record-finder-input]");
  await input.pressSequentially("private-search", { delay: 80 });
  await expect.poll(() => analytics.events("search_results").length).toBe(1);
  expect(analytics.events("search_results")[0][2]).toMatchObject({
    search_source: "record_finder",
    result_count: 1,
  });
  await input.dispatchEvent("input");
  await page.waitForTimeout(850);
  expect(analytics.events("search_results")).toHaveLength(1);
  await page.evaluate(() =>
    document.addEventListener("click", (event) => event.preventDefault()),
  );
  await page.locator(".finder-result").click();
  await expect
    .poll(() => analytics.events("search_result_selected").length)
    .toBe(1);
  expect(analytics.events("search_result_selected")[0][2]).toMatchObject({
    search_source: "record_finder",
    result_category: "agency",
    result_count: 1,
  });
  await input.fill("private-no-match");
  await expect
    .poll(() => analytics.events("coverage_search_no_results").length)
    .toBe(1);
  expect(analytics.events("coverage_search_no_results")[0][2]).toMatchObject({
    search_source: "record_finder",
    page_path: "/find-records/",
    query_length: "private-no-match".length,
    result_count: 0,
  });
  expect(analytics.events("search_results").at(-1)[2]).toMatchObject({
    search_source: "record_finder",
    result_count: 0,
  });
  // The finder has no state filter, so none of its events names a state.
  for (const name of [
    "search_results",
    "search_result_selected",
    "coverage_search_no_results",
  ]) {
    for (const event of analytics.events(name)) {
      expect(event[2]).not.toHaveProperty("search_state");
    }
  }
  expect(JSON.stringify(analytics.commands)).not.toContain("private-");
});

for (const failure of ["http", "json"]) {
  test(`finder does not measure completed outcomes after a ${failure} dataset failure`, async ({
    page,
    baseURL,
  }) => {
    const analytics = await visitSite(
      page,
      baseURL,
      "https://policeconduct.org/find-records/",
    );
    await page.route("**/find-records/data.json", (route) =>
      route.fulfill({
        status: failure === "http" ? 503 : 200,
        contentType: "application/json",
        body: failure === "http" ? "[]" : "invalid json",
      }),
    );
    await page
      .locator("[data-record-finder-input]")
      .fill("private-unavailable");
    await expect(page.locator("[data-finder-status]")).toHaveText(
      "Unable to load records. Check your connection and try again.",
    );
    await expect(page.locator("[data-finder-no-results]")).toBeHidden();
    await page.waitForTimeout(850);
    expect(analytics.events("search_results")).toEqual([]);
    expect(analytics.events("coverage_search_no_results")).toEqual([]);
  });
}

// A stub index: its `filters` lists one state and its `search` finds nothing.
test("masthead reports a search with no results once per term and state", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/about/contact/",
  );
  await page.route("**/pagefind/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "export const filters = async () => ({ state: { Texas: 1 } }); export const search = async () => ({ results: [] });",
    }),
  );
  const input = page.getByRole("combobox", { name: "Search records" });
  await input.pressSequentially("private-no-match", { delay: 80 });
  await expect
    .poll(() => analytics.events("coverage_search_no_results").length)
    .toBe(1);
  expect(analytics.events("search_results")[0][2]).toMatchObject({
    search_source: "masthead",
    result_count: 0,
    search_state: "all",
  });
  expect(analytics.events("coverage_search_no_results")[0][2]).toMatchObject({
    search_source: "masthead",
    page_path: "/about/contact/",
    query_length: "private-no-match".length,
    result_count: 0,
    search_state: "all",
  });
  await page.getByLabel("State", { exact: true }).selectOption("Texas");
  await expect
    .poll(() => analytics.events("coverage_search_no_results").length)
    .toBe(2);
  expect(analytics.events("coverage_search_no_results")[1][2]).toMatchObject({
    search_source: "masthead",
    page_path: "/about/contact/",
    query_length: "private-no-match".length,
    result_count: 0,
    search_state: "Texas",
  });
  // The same term and state again is not a new search.
  await input.dispatchEvent("input");
  await page.waitForTimeout(850);
  expect(analytics.events("search_results")).toHaveLength(2);
  expect(analytics.events("coverage_search_no_results")).toHaveLength(2);
  expect(JSON.stringify(analytics.commands)).not.toContain("private-");
});

for (const selection of ["keyboard", "mouse"]) {
  test(`masthead counts one settled search and one ${selection} selection`, async ({
    page,
    baseURL,
  }) => {
    const { index, errors } = await createIndex();
    expect(errors).toEqual([]);
    if (!index) throw new Error("Pagefind did not create an index");
    let files;
    try {
      // Ten agency pages: six in Texas and four in Oklahoma.
      for (let number = 0; number < 10; number += 1) {
        const state = number < 6 ? "Texas" : "Oklahoma";
        const added = await index.addHTMLFile({
          url: `/tx/fixture-county/fixture-place/fixture-agency-${number}/?q=private-search`,
          content: `<html lang="en"><head><title>private-result-label ${number}</title></head><body data-pagefind-body>private-search<span data-pagefind-filter="state:${state}"></span></body></html>`,
        });
        expect(added.errors).toEqual([]);
      }
      const generated = await index.getFiles();
      expect(generated.errors).toEqual([]);
      files = generated.files;
    } finally {
      await close();
    }
    const analytics = await visitSite(
      page,
      baseURL,
      "https://policeconduct.org/about/contact/",
    );
    await page.route("**/pagefind/**", async (route) => {
      const asset = new URL(route.request().url()).pathname.slice(
        "/pagefind/".length,
      );
      const file = files.find((entry) => entry.path === asset);
      if (!file) throw new Error(`Missing Pagefind asset: ${asset}`);
      await route.fulfill({
        body: Buffer.from(file.content),
        contentType: asset.endsWith(".js")
          ? "text/javascript"
          : asset.endsWith(".wasm")
            ? "application/wasm"
            : "application/octet-stream",
      });
    });
    const input = page.getByRole("combobox", { name: "Search records" });
    const results = page
      .getByRole("listbox", { name: "Search results" })
      .getByRole("option");
    await input.pressSequentially("private-search", { delay: 80 });
    await expect(results).toHaveCount(8);
    await expect.poll(() => analytics.events("search_results").length).toBe(1);
    expect(analytics.events("search_results")[0][2]).toMatchObject({
      search_source: "masthead",
      result_count: 10,
      search_state: "all",
    });
    // A normal pause longer than the UI's 150ms render debounce is still
    // typing, not a second settled search. The engine is already warm here.
    await input.fill("private");
    await page.waitForTimeout(350);
    expect(analytics.events("search_results")).toHaveLength(1);
    await input.fill("private-search");
    await input.dispatchEvent("input");
    await page.waitForTimeout(850);
    expect(analytics.events("search_results")).toHaveLength(1);
    // The same term with a new state is a new search: exactly one new event.
    await page.getByLabel("State", { exact: true }).selectOption("Texas");
    await expect(results).toHaveCount(6);
    await expect.poll(() => analytics.events("search_results").length).toBe(2);
    expect(analytics.events("search_results")[1][2]).toMatchObject({
      search_source: "masthead",
      result_count: 6,
      search_state: "Texas",
    });
    // The same term and state again is not a new search.
    await input.dispatchEvent("input");
    await page.waitForTimeout(850);
    expect(analytics.events("search_results")).toHaveLength(2);
    // Capture the real navigation without asking the local corpus for this
    // generated search fixture's page.
    await page.route("**/fixture-agency-*/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "Selected fixture" }),
    );
    if (selection === "keyboard") {
      await input.press("ArrowDown");
      await input.press("Enter");
    } else {
      await results.first().click();
    }
    await expect
      .poll(() => analytics.events("search_result_selected").length)
      .toBe(1);
    expect(analytics.events("search_result_selected")[0][2]).toMatchObject({
      search_source: "masthead",
      result_count: 6,
      search_state: "Texas",
    });
    // The masthead sorts no result into a category.
    for (const name of ["search_results", "search_result_selected"]) {
      for (const event of analytics.events(name)) {
        expect(event[2]).not.toHaveProperty("result_category");
      }
    }
    expect(JSON.stringify(analytics.commands)).not.toContain("private-");
  });
}

test("donation clicks preserve amount, frequency, and club fields", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/donate/",
  );
  await page.evaluate(() => {
    document.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("a")) {
        event.preventDefault();
      }
    });
  });
  const amount = page.locator("[data-preset-button]").first();
  const amountKey = await amount.getAttribute("data-amount-key");
  const amountLabel = await amount.getAttribute("data-amount-label");
  await amount.click();
  await page.locator('label[for="frequency-oneTime"]').click();
  await amount.click();
  await expect
    .poll(() => analytics.events("donation_amount_clicked").length)
    .toBe(2);
  expect(
    analytics.events("donation_amount_clicked").map((entry) => entry[2]),
  ).toMatchObject([
    { amount_key: amountKey, amount_label: amountLabel, frequency: "monthly" },
    { amount_key: amountKey, amount_label: amountLabel, frequency: "oneTime" },
  ]);
  const club = page
    .locator('[data-club-button][data-club-frequency="annual"]')
    .first();
  await club.click();
  await expect
    .poll(() => analytics.events("donation_club_clicked").length)
    .toBe(1);
  expect(analytics.events("donation_club_clicked")[0][2]).toMatchObject({
    club_frequency: "annual",
    club_key: await club.getAttribute("data-club-key"),
    club_name: await club.getAttribute("data-club-name"),
  });
});

for (const verificationPending of [true, false, undefined]) {
  test(`submission receipt distinguishes verificationPending=${verificationPending}`, async ({
    page,
    baseURL,
  }) => {
    const analytics = await visitSite(
      page,
      baseURL,
      "https://policeconduct.org/about/contact/",
      {
        formResponse: {
          verificationPending,
          verificationFailureReason: verificationPending
            ? undefined
            : "send_failed",
          message: "Fixture submission received.",
        },
      },
    );
    const form = page.locator('form[name="contact"]');
    await form.locator("#whoami").selectOption("other");
    await form.locator("#fullName").fill("Fixture Submitter");
    await form.locator("#email").fill("fixture@example.org");
    await form.locator("#message").fill("private-form-message");
    await form.locator('button[type="submit"]').click();
    await expect(form.locator("[data-form-submit-success]")).toBeVisible();
    await expect
      .poll(() => analytics.events("form_submit_success").length)
      .toBe(1);
    expect(analytics.submissions).toHaveLength(1);
    expect(analytics.events("form_submit_success")[0][2]).toMatchObject({
      form_name: "contact",
      response_status: 200,
      verification_email_status:
        verificationPending === true
          ? "pending"
          : verificationPending === false
            ? "failed"
            : "unknown",
    });
    if (verificationPending !== false) {
      expect(analytics.events("form_verification_email_failed")).toEqual([]);
    } else {
      expect(analytics.events("form_verification_email_failed")).toHaveLength(
        1,
      );
      expect(
        analytics.events("form_verification_email_failed")[0][2],
      ).toMatchObject({
        form_name: "contact",
        response_status: 200,
        verification_email_status: "failed",
        failure_stage: "verification_email",
        failure_reason: "send_failed",
      });
      expect(analytics.events("form_submit_error")).toEqual([]);
    }
    expect(JSON.stringify(analytics.commands)).not.toContain(
      "private-form-message",
    );
    expect(JSON.stringify(analytics.commands)).not.toContain(
      "fixture@example.org",
    );
  });
}

test("an HTTP submission failure records its stage and never claims receipt", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/about/contact/",
    { responseStatus: 503, formResponse: { error: "private-api-error" } },
  );
  const form = page.locator('form[name="contact"]');
  await form.locator("#whoami").selectOption("other");
  await form.locator("#fullName").fill("Fixture Submitter");
  await form.locator("#email").fill("fixture@example.org");
  await form.locator("#message").fill("private-form-message");
  await form.locator('button[type="submit"]').click();
  await expect(form.locator("[data-form-submit-error]")).toBeVisible();
  await expect.poll(() => analytics.events("form_submit_error").length).toBe(1);
  expect(analytics.events("form_submit_error")[0][2]).toMatchObject({
    form_name: "contact",
    response_status: 503,
    failure_stage: "request",
  });
  expect(analytics.events("form_submit_success")).toEqual([]);
  expect(JSON.stringify(analytics.commands)).not.toContain("private-");
});

test("verification failure reasons never copy free text from the API", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/about/contact/",
    {
      formResponse: {
        verificationPending: false,
        verificationFailureReason: "private-api-detail",
      },
    },
  );
  const form = page.locator('form[name="contact"]');
  await form.locator("#whoami").selectOption("other");
  await form.locator("#fullName").fill("Fixture Submitter");
  await form.locator("#email").fill("fixture@example.org");
  await form.locator("#message").fill("private-form-message");
  await form.locator('button[type="submit"]').click();
  await expect
    .poll(() => analytics.events("form_verification_email_failed").length)
    .toBe(1);
  expect(
    analytics.events("form_verification_email_failed")[0][2],
  ).toMatchObject({
    failure_reason: "unknown",
  });
  expect(JSON.stringify(analytics.commands)).not.toContain("private-");
});

test("advanced consent remembers choices and withdrawal keeps advertising denied", async ({
  page,
  baseURL,
}) => {
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/about/contact/",
    { keepConsentOpen: true },
  );
  const panel = page.getByRole("dialog", { name: "Your privacy choices" });
  const decline = page.getByRole("button", {
    name: "Decline all",
    exact: true,
  });
  const settings = page.getByRole("button", {
    name: "Your privacy choices",
    exact: true,
  });
  await expect(panel).toBeVisible();
  await expect.poll(() => analytics.tagLoads.length).toBe(1);
  expect(
    analytics.tagLoads[0].queue.find((entry) => entry[0] === "consent")[2],
  ).toEqual({
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  await decline.click();
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(panel).toBeHidden();
  expect(
    await page.evaluate(
      () =>
        Array.from(window.dataLayer).find((entry) => entry[0] === "consent")[2]
          .analytics_storage,
    ),
  ).toBe("denied");
  await settings.click();
  await page
    .getByRole("checkbox", { name: "Analytics cookies", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await page.reload();
  await expect(panel).toBeHidden();
  expect(
    await page.evaluate(
      () =>
        Array.from(window.dataLayer).find((entry) => entry[0] === "consent")[2]
          .analytics_storage,
    ),
  ).toBe("granted");
  await page.context().addCookies([
    { name: "_ga", value: "fixture", domain: ".policeconduct.org", path: "/" },
    {
      name: "_ga_FIXTURE",
      value: "fixture",
      domain: "policeconduct.org",
      path: "/",
    },
  ]);
  await settings.click();
  await decline.click();
  const lastConsent = await page.evaluate(
    () =>
      Array.from(window.dataLayer)
        .filter((entry) => entry[0] === "consent")
        .at(-1)[2],
  );
  expect(lastConsent).toEqual({
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  expect(
    (await page.context().cookies()).filter((cookie) =>
      cookie.name.startsWith("_ga"),
    ),
  ).toEqual([]);
  expect(
    await settings.evaluate((element) => element === document.activeElement),
  ).toBe(true);
  await page.evaluate(() =>
    window.__IPC_ANALYTICS__.track("fixture_after_decline"),
  );
  await expect
    .poll(() => analytics.events("fixture_after_decline").length)
    .toBe(1);
});

test("unavailable choice storage defaults to denied and reports unsaved acceptance", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error("Storage unavailable");
    };
    Storage.prototype.setItem = () => {
      throw new Error("Storage unavailable");
    };
  });
  const analytics = await visitSite(
    page,
    baseURL,
    "https://policeconduct.org/about/contact/",
    { keepConsentOpen: true },
  );
  await expect(
    page.getByRole("dialog", { name: "Your privacy choices" }),
  ).toBeVisible();
  expect(
    analytics.commands.find((entry) => entry[0] === "consent")[2]
      .analytics_storage,
  ).toBe("denied");
  await page.getByRole("button", { name: "Allow all", exact: true }).click();
  await expect(page.locator("[data-consent-status]")).toContainText(
    "could not save",
  );
  await page.reload();
  expect(
    await page.evaluate(
      () =>
        Array.from(window.dataLayer).find((entry) => entry[0] === "consent")[2]
          .analytics_storage,
    ),
  ).toBe("denied");
});

test("a browser with no dialog element shows the choices and saves one", async ({
  page,
  baseURL,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    delete HTMLDialogElement.prototype.showModal;
    delete HTMLDialogElement.prototype.close;
  });
  await visitSite(page, baseURL, "https://policeconduct.org/about/contact/", {
    keepConsentOpen: true,
  });
  const panel = page.locator("[data-analytics-consent]");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("position", "fixed");
  await page.locator('[data-analytics-choice="denied"]').click();
  await expect(panel).toBeHidden();
  expect(
    await page.evaluate(() =>
      window.localStorage.getItem("ipc-analytics-consent-v1"),
    ),
  ).toBe('{"analytics":"denied","advertising":"denied"}');
  await page.locator("[data-privacy-settings]").click();
  await expect(panel).toBeVisible();
  expect(errors).toEqual([]);
});

test("advertising opt-in is independent, persists and can be withdrawn", async ({
  page,
  baseURL,
}) => {
  await visitSite(page, baseURL, "https://policeconduct.org/about/contact/", {
    keepConsentOpen: true,
  });
  await page.locator("[data-advertising-enabled]").check();
  await page.locator("[data-analytics-save]").click();
  await page.reload();
  await expect(page.locator("[data-privacy-settings]")).toBeVisible();
  const state = await page.evaluate(
    () =>
      Array.from(window.dataLayer).find((entry) => entry[0] === "consent")[2],
  );
  expect(state).toEqual({
    analytics_storage: "denied",
    ad_storage: "granted",
    ad_user_data: "granted",
    ad_personalization: "granted",
  });
  await page.locator("[data-privacy-settings]").click();
  await expect(page.locator("[data-advertising-enabled]")).toBeChecked();
  await page.locator('[data-analytics-choice="denied"]').click();
  const latest = await page.evaluate(
    () =>
      Array.from(window.dataLayer)
        .filter((entry) => entry[0] === "consent")
        .at(-1)[2],
  );
  expect(Object.values(latest)).toEqual([
    "denied",
    "denied",
    "denied",
    "denied",
  ]);
  const flags = await page.evaluate(
    () =>
      Array.from(window.dataLayer)
        .filter(
          (entry) => entry[0] === "set" && "allow_google_signals" in entry[1],
        )
        .at(-1)[1],
  );
  expect(flags).toEqual({
    allow_ad_personalization_signals: false,
    allow_google_signals: false,
  });
});

test("a Global Privacy Control signal keeps advertising off", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "globalPrivacyControl", {
      get: () => true,
    }),
  );
  await visitSite(page, baseURL, "https://policeconduct.org/about/contact/", {
    keepConsentOpen: true,
  });
  await expect(page.locator("[data-advertising-enabled]")).toBeDisabled();
  await expect(page.locator("[data-gpc-note]")).toBeVisible();
  await page.locator('[data-analytics-choice="granted"]').click();
  const latest = await page.evaluate(
    () =>
      Array.from(window.dataLayer)
        .filter((entry) => entry[0] === "consent")
        .at(-1)[2],
  );
  expect(latest).toEqual({
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  const flags = await page.evaluate(
    () =>
      Array.from(window.dataLayer)
        .filter(
          (entry) => entry[0] === "set" && "allow_google_signals" in entry[1],
        )
        .at(-1)[1],
  );
  expect(flags).toEqual({
    allow_ad_personalization_signals: false,
    allow_google_signals: false,
  });
});

const CONSENT_PAGE = "https://policeconduct.org/about/contact/";
const CHOICE_KEY = "ipc-analytics-consent-v1";
const consentFor = (analytics, advertising) => ({
  analytics_storage: analytics,
  ad_storage: advertising,
  ad_user_data: advertising,
  ad_personalization: advertising,
});
const flagsFor = (advertising) => ({
  allow_ad_personalization_signals: advertising === "granted",
  allow_google_signals: advertising === "granted",
});
// The commands queued after the first `from` entries of the data layer.
const queuedSince = (page, from) =>
  page.evaluate(
    (start) =>
      Array.from(window.dataLayer)
        .slice(start)
        .map((entry) => Array.from(entry)),
    from,
  );
const firstConsent = (page) =>
  page.evaluate(
    () =>
      Array.from(window.dataLayer).find((entry) => entry[0] === "consent")[2],
  );
const lastConsentUpdate = (page) =>
  page.evaluate(
    () =>
      Array.from(window.dataLayer)
        .filter((entry) => entry[0] === "consent" && entry[1] === "update")
        .at(-1)?.[2],
  );

for (const [label, button, boxes, analytics, advertising] of [
  ["Allow all", "Allow all", null, "granted", "granted"],
  [
    "Save preferences with only Analytics checked",
    "Save preferences",
    [true, false],
    "granted",
    "denied",
  ],
  [
    "Save preferences with only Advertising checked",
    "Save preferences",
    [false, true],
    "denied",
    "granted",
  ],
  [
    "Save preferences with both boxes checked",
    "Save preferences",
    [true, true],
    "granted",
    "granted",
  ],
  [
    "Save preferences with neither box checked",
    "Save preferences",
    [false, false],
    "denied",
    "denied",
  ],
  ["Decline all", "Decline all", null, "denied", "denied"],
]) {
  test(`${label} sets every consent key and both advertising flags`, async ({
    page,
    baseURL,
  }) => {
    await visitSite(page, baseURL, CONSENT_PAGE, { keepConsentOpen: true });
    const panel = page.getByRole("dialog", { name: "Your privacy choices" });
    await expect(panel).toBeVisible();
    if (boxes) {
      await page
        .getByRole("checkbox", { name: "Analytics cookies", exact: true })
        .setChecked(boxes[0]);
      await page
        .getByRole("checkbox", { name: "Advertising", exact: true })
        .setChecked(boxes[1]);
    }
    const before = await page.evaluate(() => window.dataLayer.length);
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(panel).toBeHidden();
    const queued = await queuedSince(page, before);
    expect(
      queued.filter((entry) => entry[0] === "consent").map((entry) => entry[1]),
    ).toEqual(["update"]);
    expect(queued.find((entry) => entry[0] === "consent")[2]).toEqual(
      consentFor(analytics, advertising),
    );
    expect(queued.filter((entry) => entry[0] === "set")).toEqual([
      ["set", flagsFor(advertising)],
    ]);
  });
}

test("the dialog says what each button does and what Advertising allows", async ({
  page,
  baseURL,
}) => {
  await visitSite(page, baseURL, CONSENT_PAGE, { keepConsentOpen: true });
  const panel = page.getByRole("dialog", { name: "Your privacy choices" });
  await expect(panel).toContainText(
    "Allow all turns on analytics cookies and advertising. Save preferences saves only the boxes you check.",
  );
  await expect(panel).toContainText(
    "Let Google use your visits to this site to personalize the ads you see on other sites.",
  );
  await expect(panel).not.toContainText("ad measurement");
  await expect(panel).not.toContainText("Choose separately");
});

test("a failed save removes the earlier saved choice", async ({
  page,
  baseURL,
}) => {
  await visitSite(page, baseURL, CONSENT_PAGE, { keepConsentOpen: true });
  await page.evaluate(
    (key) =>
      window.localStorage.setItem(
        key,
        JSON.stringify({ analytics: "granted", advertising: "granted" }),
      ),
    CHOICE_KEY,
  );
  await page.reload();
  expect(await firstConsent(page)).toEqual(consentFor("granted", "granted"));
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("Storage is full");
    };
  });
  await page
    .getByRole("button", { name: "Your privacy choices", exact: true })
    .click();
  await page.getByRole("button", { name: "Decline all", exact: true }).click();
  await expect(page.locator("[data-consent-status]")).toContainText(
    "could not save",
  );
  await page.reload();
  expect(await firstConsent(page)).toEqual(consentFor("denied", "denied"));
});

test("Save preferences returns focus to Your privacy choices", async ({
  page,
  baseURL,
}) => {
  await visitSite(page, baseURL, CONSENT_PAGE);
  const panel = page.getByRole("dialog", { name: "Your privacy choices" });
  const settings = page.getByRole("button", {
    name: "Your privacy choices",
    exact: true,
  });
  await expect(panel).toBeHidden();
  await settings.click();
  await expect(panel).toBeVisible();
  await page
    .getByRole("button", { name: "Save preferences", exact: true })
    .click();
  await expect(panel).toBeHidden();
  await expect(settings).toBeFocused();
});

test("a choice made or cleared in one tab applies in the other tab", async ({
  context,
  baseURL,
}) => {
  const first = await context.newPage();
  const second = await context.newPage();
  try {
    await visitSite(first, baseURL, CONSENT_PAGE, { keepConsentOpen: true });
    await visitSite(second, baseURL, CONSENT_PAGE, { keepConsentOpen: true });
    const otherPanel = second.getByRole("dialog", {
      name: "Your privacy choices",
    });
    await expect(otherPanel).toBeVisible();
    await first.getByRole("button", { name: "Allow all", exact: true }).click();
    await expect
      .poll(() => lastConsentUpdate(second))
      .toEqual(consentFor("granted", "granted"));
    await expect(otherPanel).toBeHidden();
    await first.evaluate(
      (key) => window.localStorage.removeItem(key),
      CHOICE_KEY,
    );
    await expect
      .poll(() => lastConsentUpdate(second))
      .toEqual(consentFor("denied", "denied"));
    await expect(otherPanel).toBeVisible();
  } finally {
    await first.unrouteAll({ behavior: "wait" });
    await second.unrouteAll({ behavior: "wait" });
  }
});

for (const saved of [
  "invalid",
  "granted",
  '{"analytics":"granted"}',
  '{"analytics":"yes","advertising":"granted"}',
]) {
  test(`the stored value ${saved} counts as no choice`, async ({
    page,
    baseURL,
  }) => {
    await visitSite(page, baseURL, CONSENT_PAGE, { keepConsentOpen: true });
    await page.evaluate(
      ([key, value]) => window.localStorage.setItem(key, value),
      [CHOICE_KEY, saved],
    );
    await page.reload();
    await expect(
      page.getByRole("dialog", { name: "Your privacy choices" }),
    ).toBeVisible();
    expect(await firstConsent(page)).toEqual(consentFor("denied", "denied"));
  });
}

for (const notice of ["cookie", "privacy"]) {
  test(`the ${notice} notice describes the privacy choices as the dialog does`, async ({
    page,
    baseURL,
  }) => {
    await visitSite(
      page,
      baseURL,
      `https://policeconduct.org/legal-notice/${notice}/`,
    );
    const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    for (const phrase of [
      "Your privacy choices",
      "limited measurements without",
      "do not sell or actively share",
    ]) {
      expect(text).toContain(phrase);
    }
    for (const phrase of [
      "ad measurement",
      "notification banner",
      "track and target",
      "Remarketing",
      "Cookie settings",
      "for money",
    ]) {
      expect(text).not.toContain(phrase);
    }
  });
}
