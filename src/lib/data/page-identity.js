import { readFile } from "node:fs/promises";
import { pageIdentities } from "#src/lib/page-identity.js";

// A release build reads the rows scripts/refresh-build-projections.mjs exported
// for it. The dev server has no export and reads the same rows once.
const loadRows = async () => {
  if (process.env.RELEASE_ID)
    return JSON.parse(await readFile(".release/page-path.json", "utf8"));
  // Importing db.js requires DATABASE_URL, which a release build may not need here.
  const { withDb } = await import("#src/lib/db.js");
  return withDb(async (client) => {
    const { rows } = await client.query(
      "select path, page_type, entity_kind, entity_id from public.page_path",
    );
    return rows;
  });
};

/** @type {Promise<Map<string, import("#src/lib/page-identity.js").PageIdentity>> | undefined} */
let identities;

/**
 * The identity of the page at `path`, or undefined when public.page_path has no
 * row for it (the FAQ, a numbered list page).
 * @param {string} path
 */
export const loadPageIdentity = async (path) => {
  identities ??= loadRows().then(pageIdentities);
  return (await identities).get(path);
};
