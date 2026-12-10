import assert from "node:assert/strict";
import test from "node:test";
import { listedPaths, pageIdentityOf } from "./page-records.mjs";

const script = (value) =>
  `<script type="application/ld+json">${JSON.stringify(value)}</script>`;
const identifier = {
  "@type": "PropertyValue",
  propertyID: "policeconduct.org/Agency/personnel/",
  value: "a1",
};

test("a page's identity is read from any of its ld+json blocks", () => {
  const identity = { propertyID: identifier.propertyID, value: "a1" };
  for (const html of [
    script({ "@type": "Person", identifier: "badge 1" }) +
      script({ "@type": "WebPage", identifier }),
    script({ "@graph": [{ "@type": "WebSite" }, { identifier }] }),
  ])
    assert.deepEqual(pageIdentityOf(html), identity);
});

test("a page without our identifier has none", () => {
  for (const html of [
    "<h1>FAQ</h1>",
    script({ identifier: "x" }),
    script({ identifier: { ...identifier, propertyID: "docket" } }),
  ])
    assert.equal(pageIdentityOf(html), null);
});

test("listed pages are read in order from both list forms", () => {
  const html = script({
    "@type": "CollectionPage",
    mainEntity: {
      "@type": "ItemList",
      itemListElement: [
        { url: "https://www.example.org/a/" },
        { item: { url: "https://www.example.org/b" } },
      ],
    },
  });
  assert.deepEqual(listedPaths(html), ["/a/", "/b/"]);
  assert.deepEqual(listedPaths("<p>no list</p>"), []);
});
