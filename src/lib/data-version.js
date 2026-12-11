/**
 * The data version is the newest entry of intake's ledger of applied changes.
 * @param {{ version: string, previous_version: string | null }[]} rows
 * @returns {string}
 */
export function headVersion(rows) {
  const replaced = new Set(rows.map((row) => row.previous_version));
  const heads = rows.filter((row) => !replaced.has(row.version));
  if (heads.length !== 1)
    throw new Error(
      `Expected one newest entry in public.data_mutation_applied, found ${heads.length}`,
    );
  return heads[0].version;
}

/** @type {Promise<string> | undefined} */
let loaded;

/** Reads the database once per process. */
export function readDataVersion() {
  loaded ??= (async () => {
    const { withDb } = await import("./db.js");
    return withDb(async (client) => {
      const { rows } = await client.query(
        "SELECT version, previous_version FROM public.data_mutation_applied",
      );
      return headVersion(rows);
    });
  })().catch((error) => {
    loaded = undefined;
    throw error;
  });
  return loaded;
}
