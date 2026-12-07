import { mkdirSync, writeFileSync } from "node:fs";
import { withDb } from "../src/lib/db.js";

const asOf = process.env.SITE_AS_OF ?? new Date().toISOString().slice(0, 10);

await withDb(async (client) => {
  const { rows } = await client.query(
    "select public.refresh_site_projections($1)::text as refreshed_at",
    [asOf],
  );
  const refreshedAt = rows[0].refreshed_at;
  console.log(`Refreshed site projections as of ${asOf} at ${refreshedAt}`);
  if (!process.env.RELEASE_ID) return;
  const pagePath = await client.query(
    "select path, page_type, entity_kind, entity_id, state_path, state_code, lastmod, status from public.page_path",
  );
  mkdirSync(".release", { recursive: true });
  writeFileSync(".release/refreshed-at", `${refreshedAt}\n`);
  writeFileSync(".release/page-path.json", JSON.stringify(pagePath.rows));
});
