import { readFileSync } from "node:fs";
import { withDb } from "../src/lib/db.js";

const built = readFileSync(".release/refreshed-at", "utf8").trim();
const current = await withDb(async (client) => {
  const { rows } = await client.query(
    "select refreshed_at::text as refreshed_at from public.site_refresh",
  );
  return rows[0].refreshed_at;
});
if (built !== current)
  throw new Error(
    `Another refresh replaced the data during this build: built from ${built}, database is now at ${current}`,
  );
