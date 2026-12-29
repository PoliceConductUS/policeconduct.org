import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));

// Astro resolves "#src" imports of TypeScript sources.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("#src/")) {
      return nextResolve(
        pathToFileURL(`${root}src/${specifier.slice(5)}`).href,
        context,
      );
    }
    return nextResolve(specifier, context);
  },
});
const { loadSearchStateNames, searchStateNamesFromRows, searchStateSql } =
  await import("./search-states.ts");
const { withDb } = await import("../db.js");
hooks.deregister();

const locationByPath = async (path) => {
  const { rows } = await withDb((client) =>
    client.query(
      "select location_path_id, level, display_name from public.location_path where path = $1",
      [path],
    ),
  );
  assert.equal(rows.length, 1, `one location_path row has the path ${path}`);
  return rows[0];
};

test("the loader reads site_location_ancestor joined to location_path", () => {
  assert.match(searchStateSql, /public\.site_location_ancestor/);
  assert.match(searchStateSql, /public\.location_path/);
  assert.match(searchStateSql, /ancestor_level = 'state'/);
  assert.match(searchStateSql, /display_name/);
});

test("a state row returns its own stored display_name", async () => {
  const state = await locationByPath("/tx/");
  assert.equal(state.level, "state");
  assert.deepEqual(await loadSearchStateNames([state.location_path_id]), [
    state.display_name,
  ]);
});

test("a place returns its state's name, and two states give two names", async () => {
  const state = await locationByPath("/tx/");
  const place = await locationByPath("/tx/dallas-county/irving/");
  assert.equal(place.level, "place");
  assert.deepEqual(await loadSearchStateNames([place.location_path_id]), [
    state.display_name,
  ]);
  assert.deepEqual(
    await loadSearchStateNames([
      place.location_path_id,
      state.location_path_id,
    ]),
    [state.display_name],
  );
  const otherState = await locationByPath("/ok/");
  assert.deepEqual(
    await loadSearchStateNames([
      place.location_path_id,
      otherState.location_path_id,
    ]),
    [state.display_name, otherState.display_name],
  );
});

// Every stored location_path row has a state ancestor (see verify.md), so this
// case uses the loader's own row shape: a row whose state_name is null.
test("a row with no state ancestor adds no name", () => {
  const rows = [
    { location_path_id: "no-state", state_name: null },
    { location_path_id: "in-state", state_name: "Example State" },
  ];
  assert.deepEqual(searchStateNamesFromRows(rows, ["no-state"]), []);
  assert.deepEqual(searchStateNamesFromRows(rows, ["no-state", "in-state"]), [
    "Example State",
  ]);
});

test("an id that is not in location_path throws", async () => {
  const absentId = "search-states-test-absent-id";
  const { rows } = await withDb((client) =>
    client.query(
      "select 1 from public.location_path where location_path_id = $1",
      [absentId],
    ),
  );
  assert.equal(rows.length, 0, "the id is confirmed absent");
  await assert.rejects(
    loadSearchStateNames([absentId]),
    /is not in public\.location_path/,
  );
});
