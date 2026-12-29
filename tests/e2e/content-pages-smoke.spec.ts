import { expect, test } from "./page-fixture";

const contentPages = [
  { path: "/data-and-methods/", heading: "Data and Methods" },
  {
    path: "/help-center/",
    heading: "Write Reports That Stand Up to Scrutiny",
  },
  {
    path: "/help-center/court-documents/",
    heading: "Help Us Get Court Documents",
  },
  {
    path: "/frequently-asked-questions/",
    heading: "Frequently Asked Questions",
  },
];

test.describe("content pages smoke", () => {
  for (const { path, heading } of contentPages) {
    test(`loads ${path} with its main heading`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    });
  }

  test("names the release and the data version on the page", async ({
    page,
  }) => {
    await page.goto("/data-and-methods/");

    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-release-id", /.+/);
    await expect(html).toHaveAttribute("data-data-version", /.+/);
  });

  test("links the footer to the court documents page after Help center", async ({
    page,
  }) => {
    await page.goto("/data-and-methods/");

    const helpCenter = page
      .locator("footer li")
      .filter({ has: page.locator('a[href="/help-center"]') });
    const next = helpCenter.locator("xpath=following-sibling::li[1]");
    await expect(next.getByRole("link")).toHaveText("Court documents");
    await expect(next.getByRole("link")).toHaveAttribute(
      "href",
      "/help-center/court-documents/",
    );
  });

  test("lists the court documents page in the Help Center quick links", async ({
    page,
  }) => {
    await page.goto("/help-center/");

    const row = page.getByRole("row", { name: /Help get court documents/ });
    const link = row.getByRole("link");
    await expect(link).toHaveText("Learn how to get a missing complaint");
    await expect(link).toHaveAttribute("href", "/help-center/court-documents/");
  });

  test("shows the court documents page's sections, links and no fee amounts", async ({
    page,
  }) => {
    await page.goto("/help-center/court-documents/");

    const main = page.locator("main");
    const externalLinks = [
      ["https://free.law/recap/", "Get RECAP"],
      ["https://www.courtlistener.com/", "CourtListener"],
      ["https://pacer.uscourts.gov/register-account", "Open a PACER account"],
      [
        "https://pacer.uscourts.gov/pacer-pricing-how-fees-work",
        "See PACER's prices",
      ],
    ];
    for (const [href, text] of externalLinks) {
      const link = main.locator(`a[href="${href}"]`);
      await expect(link).toHaveCount(1);
      await expect(link).toHaveText(`${text} (external)`);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link).toHaveAttribute(
        "aria-label",
        `${text} (external link, opens in a new tab)`,
      );
    }
    const donate = main.locator('a[href="/donate/"]');
    await expect(donate).toHaveCount(1);
    await expect(donate).not.toHaveAttribute("target", /.*/);
    await expect(main.locator('a[href="/civil-cases/"]')).toHaveCount(1);

    for (const name of [
      "What is a complaint?",
      "Why some complaints are missing",
      "Share what you buy: install RECAP",
      "Get a missing complaint",
      "What it costs",
      "Prefer to give money?",
    ]) {
      await expect(
        main.getByRole("heading", { level: 2, name, exact: true }),
      ).toHaveCount(1);
    }

    const text = await main.innerText();
    expect(text).not.toContain("$");
    expect(text).not.toContain("cents");
  });

  test("serves the not-found page for a missing URL", async ({ page }) => {
    const response = await page.goto("/this-page-does-not-exist/");

    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Page not found",
    );
  });
});
