import { withDb } from "#src/lib/db.js";

// One row per location_path row. `state_name` is the stored display_name of
// the row's `level = 'state'` ancestor (or of the row itself), or null when
// the row has no state ancestor.
export type SearchStateRow = {
  location_path_id: string;
  state_name: string | null;
};

export const searchStateSql = `
  select lp.location_path_id, state.display_name as state_name
  from public.location_path lp
  left join public.site_location_ancestor ancestor
    on ancestor.location_path_id = lp.location_path_id
   and ancestor.ancestor_level = 'state'
  left join public.location_path state
    on state.location_path_id = ancestor.ancestor_location_path_id
`;

// The distinct state names of the given location_path ids, in stored form. An
// id that is not a location_path row throws; an id with no state ancestor adds
// no name.
export const searchStateNamesFromRows = (
  rows: readonly SearchStateRow[],
  locationPathIds: readonly string[],
): string[] => {
  const namesById = new Map<string, string[]>();
  for (const row of rows) {
    const names = namesById.get(row.location_path_id) ?? [];
    if (row.state_name !== null) names.push(row.state_name);
    namesById.set(row.location_path_id, names);
  }
  const stateNames = new Set<string>();
  for (const id of locationPathIds) {
    const names = namesById.get(id);
    if (!names) {
      throw new Error(`location_path_id ${id} is not in public.location_path.`);
    }
    for (const name of names) stateNames.add(name);
  }
  return [...stateNames];
};

let searchStateRowsCache: Promise<SearchStateRow[]> | null = null;

const loadSearchStateRows = () => {
  searchStateRowsCache ??= withDb(
    async (client) => (await client.query<SearchStateRow>(searchStateSql)).rows,
  ).catch((error: unknown) => {
    searchStateRowsCache = null;
    throw error;
  });
  return searchStateRowsCache;
};

// A page's search state filter values: the state of each location_path id the
// page's own record holds. The whole id-to-state map loads once per build.
export const loadSearchStateNames = async (
  locationPathIds: readonly string[],
): Promise<string[]> =>
  searchStateNamesFromRows(await loadSearchStateRows(), locationPathIds);
