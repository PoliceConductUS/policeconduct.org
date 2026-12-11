import assert from "node:assert/strict";
import { test } from "node:test";
import {
  administrativeAreaKindFor,
  administrativeAreaPluralFor,
  administrativeAreaPluralForState,
} from "./administrative-area-kind.ts";

const describeArea = (name) => {
  const kind = administrativeAreaKindFor(name);
  return { kind, plural: administrativeAreaPluralFor(kind) };
};

test("Orleans Parish is a Parish and plural Parishes", () => {
  assert.deepEqual(describeArea("Orleans Parish"), {
    kind: "Parish",
    plural: "Parishes",
  });
});

test("Juneau City and Borough is a City and Borough, not a Borough", () => {
  assert.deepEqual(describeArea("Juneau City and Borough"), {
    kind: "City and Borough",
    plural: "Cities and Boroughs",
  });
});

test("a state mixing kinds joins the plurals with and, once each", () => {
  const areas = [
    "Kenai Peninsula Borough",
    "Juneau City and Borough",
    "Yukon-Koyukuk Census Area",
  ].map((name) => ({
    administrativeAreaKind: administrativeAreaKindFor(name),
  }));
  assert.equal(
    administrativeAreaPluralForState(areas),
    "Boroughs and Cities and Boroughs and Census Areas",
  );
  assert.equal(
    administrativeAreaPluralForState([
      { administrativeAreaKind: "County" },
      { administrativeAreaKind: "County" },
      { administrativeAreaKind: "Parish" },
    ]),
    "Counties and Parishes",
  );
});

test("a state with no areas reads Counties", () => {
  assert.equal(administrativeAreaPluralForState([]), "Counties");
});

test("an unsupported label throws", () => {
  assert.throws(
    () => administrativeAreaKindFor("Anchorage Municipality"),
    /Unsupported county-equivalent label: Anchorage Municipality/,
  );
});
