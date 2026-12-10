// Reads what a built page says about itself in its ld+json.
import { withTrailingSlash } from "./redirect-object-key.mjs";

const structuredData = (html) =>
  [
    ...html.matchAll(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
    ),
  ].flatMap(([, json]) => {
    const value = JSON.parse(json);
    return value["@graph"] ?? [value];
  });

/** The page's record identity ({ propertyID, value }), or null. */
export function pageIdentityOf(html) {
  for (const { identifier } of structuredData(html)) {
    if (
      identifier?.["@type"] === "PropertyValue" &&
      identifier.propertyID?.startsWith("policeconduct.org/")
    )
      return { propertyID: identifier.propertyID, value: identifier.value };
  }
  return null;
}

/** The paths a list page names in its ItemList, in page order. */
export function listedPaths(html) {
  const entries = structuredData(html).flatMap((entry) => [
    entry,
    entry.mainEntity,
  ]);
  const list = entries.find((entry) => entry?.["@type"] === "ItemList");
  return (list?.itemListElement ?? []).map((item) =>
    withTrailingSlash(new URL(item.url ?? item.item.url).pathname),
  );
}
