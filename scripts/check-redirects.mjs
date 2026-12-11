// Checks that a site answers every redirect of a set written by
// scripts/build-redirects.mjs with a 301 to its target.
//
// Usage: check-redirects.mjs <origin> <set.json> [--limit <count>]
//   --limit  Check this many redirects, spread evenly over the set.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { pacedFetch } from "./paced-fetch.mjs";

export async function checkSite({ origin, redirects, limit, pace, log }) {
  const all = Object.entries(redirects);
  const step = limit && limit < all.length ? all.length / limit : 1;
  const checked = Array.from(
    { length: Math.ceil(all.length / step) },
    (_, index) => all[Math.floor(index * step)],
  );
  const get = pacedFetch(origin, pace);
  const failures = [];
  for (const [index, [from, to]] of checked.entries()) {
    const { status, headers } = await get(from, [200, 301, 302, 403, 404]);
    const location = headers.get("location");
    if (
      status !== 301 ||
      location === null ||
      new URL(location, origin).href !== new URL(to, origin).href
    ) {
      failures.push(from);
      log(`${from}: ${status} ${location ?? ""}, expected 301 ${to}`);
    }
    if ((index + 1) % 1000 === 0)
      log(`${index + 1} checked, ${failures.length} failed`);
  }
  return { checked: checked.length, failures };
}

async function main([origin, file, option, value, ...extra]) {
  const limit = option === undefined ? undefined : Number(value);
  if (
    !origin ||
    !file ||
    extra.length ||
    (option !== undefined &&
      (option !== "--limit" || !Number.isInteger(limit) || limit < 1))
  )
    throw new Error(
      "Usage: check-redirects.mjs <origin> <set.json> [--limit <count>]",
    );
  const { redirects } = JSON.parse(readFileSync(file, "utf8"));
  const { checked, failures } = await checkSite({
    origin,
    redirects,
    limit,
    log: console.log,
  });
  console.log(
    `${checked} redirects checked on ${origin}, ${failures.length} failed.`,
  );
  if (checked === 0 || failures.length) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
