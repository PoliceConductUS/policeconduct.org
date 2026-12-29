// Stands in for src/lib/data/search-states.js in tests that render a layout
// without a database: the fixture location id is in one state.
export const FIXTURE_LOCATION_PATH_ID = "fixture-location";
export const FIXTURE_STATE_NAME = "Example State";

export const loadSearchStateNames = async (locationPathIds) => {
  for (const id of locationPathIds) {
    if (id !== FIXTURE_LOCATION_PATH_ID) {
      throw new Error(`location_path_id ${id} is not the fixture location.`);
    }
  }
  return locationPathIds.length > 0 ? [FIXTURE_STATE_NAME] : [];
};
