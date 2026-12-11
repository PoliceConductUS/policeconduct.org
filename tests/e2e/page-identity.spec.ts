import type { Page } from "@playwright/test";
import { expect, test } from "./page-fixture";

type Entry = {
  identifier?: { propertyID?: string; value?: string };
  mainEntity?: { itemListElement?: { url: string }[] };
};

const structuredData = (page: Page) =>
  page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((scripts) =>
      scripts.map((script) => JSON.parse(script.textContent!) as Entry),
    );

// The redirect build finds a moved page by these values.
const recordIdentity = async (page: Page, path: string) => {
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  return (await structuredData(page))
    .map((entry) => entry.identifier)
    .filter((entry) => entry?.propertyID?.startsWith("policeconduct.org/"));
};

test("a record's page and the page below it name the record", async ({
  page,
}) => {
  await page.goto("/tx/dallas-county/irving/agencies/");
  const agencyPath = await page
    .locator(".alpha-group a")
    .first()
    .getAttribute("href");
  const own = await recordIdentity(page, agencyPath!);
  expect(own).toEqual([
    {
      "@type": "PropertyValue",
      propertyID: "policeconduct.org/Agency/",
      value: expect.stringMatching(/^\S+$/),
    },
  ]);
  expect(await recordIdentity(page, `${agencyPath}personnel/`)).toEqual([
    { ...own[0], propertyID: "policeconduct.org/Agency/personnel/" },
  ]);
});

test("a page without a record names none", async ({ page }) => {
  expect(await recordIdentity(page, "/frequently-asked-questions/")).toEqual(
    [],
  );
});

for (const path of ["/civil-cases/page/2/", "/tx/counties/page/2/"]) {
  test(`${path} lists the pages it links to`, async ({ page }) => {
    expect(await recordIdentity(page, path)).toEqual([]);
    const lists = (await structuredData(page)).flatMap(
      (entry) => entry.mainEntity?.itemListElement ?? [],
    );
    expect(lists.length).toBeGreaterThan(0);
    const first = new URL(lists[0].url).pathname;
    await expect(page.locator(`main a[href="${first}"]`).first()).toBeVisible();
  });
}
